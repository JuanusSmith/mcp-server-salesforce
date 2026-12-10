import jsforce from 'jsforce';
import type Connection from 'jsforce/lib/connection.js';
import { ConnectionType, ConnectionConfig, SalesforceCLIResponse } from '../types/connection.js';
import https from 'https';
import querystring from 'querystring';
import { execFile } from 'child_process';
import { existsSync } from 'fs';
import { promisify } from 'util';
import { redactSensitiveFields } from './logging.js';

const execFileAsync = promisify(execFile);

const CONNECTION_TIMEOUT = 60000; // 60 seconds for API calls
const OAUTH_TIMEOUT = 30000; // 30 seconds for OAuth token request

function resolveSfExecutable(): string {
  // On Windows, sf may not be in the PATH inherited by Claude Desktop.
  // Try common install locations before falling back to bare 'sf'.
  if (process.platform === 'win32') {
    const candidates = [
      process.env.SF_CLI_PATH,
      'C:\\Program Files\\sf\\bin\\sf.cmd',
      'C:\\Program Files (x86)\\sf\\bin\\sf.cmd',
    ].filter(Boolean) as string[];
    // Imported at the top: this package is an ES module, so require() is not defined here.
    for (const candidate of candidates) {
      try { if (existsSync(candidate)) return candidate; } catch {}
    }
  }
  return 'sf';
}

type ExecResult = { stdout: string; stderr: string };

/**
 * A usable Salesforce access token is a session ID: the 15- or 18-character org ID
 * (which starts with 00D), a "!", then the session part. Since sf 2.1xx,
 * `sf org display --json` hides the token behind a placeholder, which fails this check.
 */
export function isUsableAccessToken(token: unknown): token is string {
  return typeof token === 'string' && /^00D[A-Za-z0-9]{12,15}!\S+$/.test(token);
}

/**
 * Parses sf CLI --json output, skipping any warning text printed before the JSON.
 * With FORCE_COLOR set (terminals and tools such as OrgDeck set it), sf colors its JSON,
 * so terminal color codes are removed first.
 */
export function parseSfJson<T>(stdout: string): T {
  const plain = stdout.replace(/\x1b\[[0-9;]*m/g, '');
  const jsonStart = plain.indexOf('{');
  return JSON.parse(jsonStart >= 0 ? plain.slice(jsonStart) : plain) as T;
}

/**
 * Runs the sf CLI, with color and auto-update off so the output is plain JSON.
 * On Windows sf is a .cmd file, which needs a shell, and the shell splits an unquoted
 * path like C:\Program Files\sf\bin\sf.cmd at the space, so quote it.
 */
function runSf(args: string[]): Promise<ExecResult> {
  const isWindows = process.platform === 'win32';
  const sf = resolveSfExecutable();
  const command = isWindows && sf.includes(' ') ? `"${sf}"` : sf;
  const env = { ...process.env, NO_COLOR: '1', FORCE_COLOR: '0', SF_AUTOUPDATE_DISABLE: 'true' };
  return execFileAsync(command, args, { shell: isWindows, env });
}

// sf usernames and aliases. On Windows sf runs through a shell, so nothing else is passed to it.
const SAFE_ORG_NAME = /^[\w.@+\-]+$/;

/**
 * Arguments for `sf org display`. With SALESFORCE_TARGET_ORG set (a username or alias),
 * the server signs in to that org; without it, sf picks the org as usual: SF_TARGET_ORG
 * in the environment, then the project's or the global target-org config.
 */
export function sfOrgDisplayArgs(env: NodeJS.ProcessEnv = process.env): string[] {
  const targetOrg = env.SALESFORCE_TARGET_ORG?.trim();
  if (!targetOrg) return ['org', 'display', '--json'];
  if (!SAFE_ORG_NAME.test(targetOrg)) {
    throw new Error(`Invalid SALESFORCE_TARGET_ORG "${targetOrg}". Use an sf username or alias (letters, digits, and . @ + - _).`);
  }
  return ['org', 'display', '--target-org', targetOrg, '--json'];
}

function defaultExecShowAccessToken(targetOrg: string): Promise<ExecResult> {
  // --json skips the confirmation prompt, so this never waits on input.
  return runSf(['org', 'auth', 'show-access-token', '--target-org', targetOrg, '--json']);
}

/**
 * Gets the real access token with `sf org auth show-access-token`, the command newer sf
 * versions provide now that `sf org display` hides it.
 */
async function getAccessTokenFromCli(
  targetOrg: string,
  execShowAccessToken: (targetOrg: string) => Promise<ExecResult>
): Promise<string> {
  // On Windows the command runs through a shell, so allow only characters a username or alias can hold.
  if (!SAFE_ORG_NAME.test(targetOrg)) {
    throw new Error(`Unexpected org username "${targetOrg}" from sf org display.`);
  }
  let stdout = '';
  try {
    stdout = (await execShowAccessToken(targetOrg)).stdout;
  } catch (err: any) {
    stdout = err && 'stdout' in err ? err.stdout || '' : '';
  }
  let response: { status?: number; result?: { accessToken?: string } };
  try {
    response = parseSfJson(stdout);
  } catch {
    throw new Error('sf org display hid the access token, and "sf org auth show-access-token --json" did not return JSON. Update the Salesforce CLI and try again.');
  }
  const token = response.result?.accessToken;
  if (response.status !== 0 || !isUsableAccessToken(token)) {
    throw new Error(`sf org display hid the access token, and "sf org auth show-access-token --target-org ${targetOrg}" did not return one. Run it manually to diagnose.`);
  }
  return token;
}

/**
 * Reads and validates the optional SALESFORCE_API_VERSION environment variable.
 * jsforce falls back to its internal default when no version is provided, which
 * can be too old for newer Salesforce objects (e.g. AccountPlan requires 62.0+).
 * @returns The API version string (e.g. "62.0"), or undefined to use the jsforce default
 */
function getApiVersion(): string | undefined {
  const apiVersion = process.env.SALESFORCE_API_VERSION;
  if (!apiVersion) return undefined;
  if (!/^\d+\.\d$/.test(apiVersion)) {
    throw new Error(`Invalid SALESFORCE_API_VERSION "${apiVersion}". Expected a version like "62.0".`);
  }
  return apiVersion;
}

export async function getSalesforceOrgInfo(
  execSfOrgDisplay?: () => Promise<ExecResult>,
  execShowAccessToken: (targetOrg: string) => Promise<ExecResult> = defaultExecShowAccessToken
): Promise<SalesforceCLIResponse> {
  try {
    if (!execSfOrgDisplay) {
      // Built here, outside the try below, so a bad SALESFORCE_TARGET_ORG reports itself.
      const displayArgs = sfOrgDisplayArgs();
      execSfOrgDisplay = () => runSf(displayArgs);
      console.error(`Executing Salesforce CLI: sf ${displayArgs.join(' ')}`);
    }

    let stdout = '';
    let execError: Error | null = null;
    try {
      // Use execFile instead of exec to avoid shell injection surface
      const result = await execSfOrgDisplay();
      stdout = result.stdout;
    } catch (err: any) {
      execError = err;
      if (err?.code === 'ENOENT' || err?.message?.includes('command not found') || err?.message?.includes('not recognized')) {
        throw err;
      }
      stdout = 'stdout' in err ? err.stdout || '' : '';
    }

    let response: SalesforceCLIResponse;
    try {
      response = parseSfJson(stdout);
    } catch (parseErr) {
      throw new Error('Failed to parse Salesforce CLI output. Ensure sf CLI is installed and configured correctly.');
    }

    // Log redacted org info (never log accessToken)
    if (response.result) {
      const safeResult = redactSensitiveFields(
        response.result as unknown as Record<string, unknown>,
        ['accessToken']
      );
      console.error('[Salesforce CLI] Org info:', JSON.stringify(safeResult));
    }

    if (execError || response.status !== 0) {
      // Pass on sf's own reason, e.g. "No authorization information found for NoSuchOrg."
      const sfReason = typeof response.message === 'string'
        ? response.message.replace(/^Parsing --target-org\s*/, '').replace(/\s*See more help with --help\s*$/, '').replace(/\s+/g, ' ').trim().replace(/\.$/, '')
        : '';
      throw new Error(`Salesforce CLI command failed (status: ${response.status})${sfReason ? `: ${sfReason}` : ''}. Run "sf org display" manually to diagnose.`);
    }

    // sf still answers for an org whose login has expired, with a stale token that fails on
    // the first API call. Say so now, while sf's reason is at hand.
    const connectedStatus = response.result?.connectedStatus;
    if (typeof connectedStatus === 'string' && /unable to refresh|expired/i.test(connectedStatus)) {
      const org = response.result.alias || response.result.username;
      throw new Error(`The sf login for ${org} has expired (${connectedStatus}). Log in again with "sf org login web --alias ${org}".`);
    }

    if (!response.result || !response.result.instanceUrl) {
      throw new Error('Salesforce CLI did not return valid credentials. Run "sf org display --json" to verify.');
    }

    // Older sf versions return the real token here; newer ones hide it, so fetch it separately
    // for the same org that sf org display reported.
    if (!isUsableAccessToken(response.result.accessToken)) {
      if (!response.result.username) {
        throw new Error('sf org display hid the access token and gave no username to fetch it with. Run "sf org display --json" to verify.');
      }
      console.error('[Salesforce CLI] sf org display hid the access token; getting it with sf org auth show-access-token');
      response.result.accessToken = await getAccessTokenFromCli(response.result.username, execShowAccessToken);
    }

    return response;
  } catch (error) {
    if (error instanceof Error) {
      if (error.message.includes('ENOENT') || error.message.includes('sf: command not found') || error.message.includes("'sf' is not recognized")) {
        throw new Error('Salesforce CLI (sf) is not installed or not in PATH. Please install the Salesforce CLI to use this authentication method.');
      }
    }
    throw new Error(`Failed to get Salesforce org info: ${error instanceof Error ? error.message : String(error)}`);
  }
}

const CACHE_TTL = 5 * 60 * 1000; // 5 minutes
let cachedConnection: { conn: Connection; expiry: number; configKey: string } | null = null;

function getConfigKey(config?: ConnectionConfig): string {
  const type = config?.type || process.env.SALESFORCE_CONNECTION_TYPE || 'User_Password';
  const url = config?.loginUrl || process.env.SALESFORCE_INSTANCE_URL || '';
  return `${type}:${url}`;
}

export function clearConnectionCache(): void {
  cachedConnection = null;
}

/**
 * Creates a Salesforce connection using either username/password or OAuth 2.0 Client Credentials Flow
 * Returns a cached connection if one exists and hasn't expired.
 * @param config Optional connection configuration
 * @returns Connected jsforce Connection instance
 */
export async function createSalesforceConnection(config?: ConnectionConfig): Promise<Connection> {
  const key = getConfigKey(config);
  if (cachedConnection && cachedConnection.configKey === key && Date.now() < cachedConnection.expiry) {
    return cachedConnection.conn;
  }
  const conn = await createFreshConnection(config);
  cachedConnection = { conn, expiry: Date.now() + CACHE_TTL, configKey: key };
  return conn;
}

/**
 * Creates a fresh Salesforce connection (no caching).
 * @param config Optional connection configuration
 * @returns Connected jsforce Connection instance
 */
async function createFreshConnection(config?: ConnectionConfig): Promise<Connection> {
  const connectionType = config?.type ||
    (process.env.SALESFORCE_CONNECTION_TYPE as ConnectionType) ||
    ConnectionType.User_Password;

  const loginUrl = config?.loginUrl ||
    process.env.SALESFORCE_INSTANCE_URL ||
    'https://login.salesforce.com';

  try {
    if (connectionType === ConnectionType.OAuth_2_0_Client_Credentials) {
      const clientId = process.env.SALESFORCE_CLIENT_ID;
      const clientSecret = process.env.SALESFORCE_CLIENT_SECRET;

      if (!clientId || !clientSecret) {
        throw new Error('SALESFORCE_CLIENT_ID and SALESFORCE_CLIENT_SECRET are required for OAuth 2.0 Client Credentials Flow');
      }

      console.error('Connecting to Salesforce using OAuth 2.0 Client Credentials Flow');

      const instanceUrl = loginUrl;
      const tokenUrl = new URL('/services/oauth2/token', instanceUrl);

      const requestBody = querystring.stringify({
        grant_type: 'client_credentials',
        client_id: clientId,
        client_secret: clientSecret
      });

      const tokenResponse = await new Promise<any>((resolve, reject) => {
        const req = https.request({
          method: 'POST',
          hostname: tokenUrl.hostname,
          path: tokenUrl.pathname,
          timeout: OAUTH_TIMEOUT,
          headers: {
            'Content-Type': 'application/x-www-form-urlencoded',
            'Content-Length': Buffer.byteLength(requestBody)
          }
        }, (res) => {
          let data = '';
          res.on('data', (chunk) => {
            data += chunk;
          });
          res.on('end', () => {
            try {
              const parsedData = JSON.parse(data);
              if (res.statusCode !== 200) {
                reject(new Error(`OAuth token request failed: ${parsedData.error}`));
              } else {
                resolve(parsedData);
              }
            } catch (e: unknown) {
              reject(new Error('Failed to parse OAuth response.'));
            }
          });
        });

        req.on('timeout', () => {
          req.destroy();
          reject(new Error('OAuth token request timed out.'));
        });

        req.on('error', (e) => {
          reject(new Error(`OAuth request error: ${e.message}`));
        });

        req.write(requestBody);
        req.end();
      });

      const conn = new jsforce.Connection({
        instanceUrl: tokenResponse.instance_url,
        accessToken: tokenResponse.access_token,
        maxRequest: 10,
        version: getApiVersion()
      });

      return conn;
    } else if (connectionType === ConnectionType.Access_Token) {
      // Direct OAuth access token authentication
      const accessToken = process.env.SALESFORCE_ACCESS_TOKEN;
      const instanceUrl = process.env.SALESFORCE_INSTANCE_URL || config?.loginUrl;

      if (!accessToken || !instanceUrl) {
        throw new Error('SALESFORCE_ACCESS_TOKEN and SALESFORCE_INSTANCE_URL are required for Access_Token authentication');
      }

      console.error(`Connecting to Salesforce using direct access token at ${instanceUrl}`);

      const conn = new jsforce.Connection({
        instanceUrl,
        accessToken,
        version: getApiVersion()
      });

      return conn;
    } else if (connectionType === ConnectionType.Salesforce_CLI) {
      console.error('Connecting to Salesforce using Salesforce CLI authentication');

      const orgInfo = await getSalesforceOrgInfo();

      const conn = new jsforce.Connection({
        instanceUrl: orgInfo.result.instanceUrl,
        accessToken: orgInfo.result.accessToken,
        maxRequest: 10,
        version: getApiVersion()
      });

      console.error(`Connected to Salesforce org: ${orgInfo.result.username} (${orgInfo.result.alias || 'No alias'})`);

      return conn;
    } else {
      const username = process.env.SALESFORCE_USERNAME;
      const password = process.env.SALESFORCE_PASSWORD;
      const token = process.env.SALESFORCE_TOKEN;

      if (!username || !password) {
        throw new Error('SALESFORCE_USERNAME and SALESFORCE_PASSWORD are required for Username/Password authentication');
      }

      console.error('Connecting to Salesforce using Username/Password authentication');

      const conn = new jsforce.Connection({
        loginUrl,
        maxRequest: 10,
        version: getApiVersion(),
      });

      await conn.login(
        username,
        password + (token || '')
      );

      return conn;
    }
  } catch (error) {
    // Log error type only — never log credentials or tokens
    const msg = error instanceof Error ? error.message : String(error);
    console.error('Error connecting to Salesforce:', msg);
    throw error;
  }
}
