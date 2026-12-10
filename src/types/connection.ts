/**
 * Enum representing the available Salesforce connection types
 */
export enum ConnectionType {
  /**
   * Standard username/password authentication with security token
   * Requires SALESFORCE_USERNAME, SALESFORCE_PASSWORD, and optionally SALESFORCE_TOKEN
   */
  User_Password = 'User_Password',
  
  /**
   * OAuth 2.0 Client Credentials Flow using client ID and secret
   * Requires SALESFORCE_CLIENT_ID and SALESFORCE_CLIENT_SECRET
   */
  OAuth_2_0_Client_Credentials = 'OAuth_2.0_Client_Credentials',
  
  /**
   * Salesforce CLI authentication using sf org display command
   * (and sf org auth show-access-token when newer sf versions hide the token).
   * Requires Salesforce CLI to be installed and an authenticated org.
   * Optional SALESFORCE_TARGET_ORG picks the org by username or alias.
   */
  Salesforce_CLI = 'Salesforce_CLI',

  /**
   * Direct OAuth access token authentication.
   * Useful when the access token is provisioned by an external system
   * (e.g. an SSO gateway, the SF CLI on another machine, a refresh-token-based proxy)
   * and only the resulting access token + instance URL are available at runtime.
   * Requires SALESFORCE_INSTANCE_URL and SALESFORCE_ACCESS_TOKEN.
   */
  Access_Token = 'Access_Token'
}

/**
 * Configuration options for Salesforce connection
 */
export interface ConnectionConfig {
  /**
   * The type of connection to use
   * @default ConnectionType.User_Password
   */
  type?: ConnectionType;
  
  /**
   * The login URL for Salesforce instance
   * @default 'https://login.salesforce.com'
   */
  loginUrl?: string;
}

/**
 * Interface for Salesforce CLI org display response
 */
export interface SalesforceCLIResponse {
  status: number;
  result: {
    id: string;
    apiVersion: string;
    accessToken: string;
    instanceUrl: string;
    username: string;
    clientId: string;
    /** "Connected", or why sf can't refresh the login. Scratch orgs may leave it out. */
    connectedStatus?: string;
    alias?: string;
  };
  warnings?: string[];
  /** On failure (status != 0): sf's error name and message, e.g. NamedOrgNotFoundError. */
  name?: string;
  message?: string;
}
