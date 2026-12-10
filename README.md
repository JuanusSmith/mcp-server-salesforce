# Salesforce MCP Server

> **Note:** This is a fork of [tsmztech/mcp-server-salesforce](https://github.com/tsmztech/mcp-server-salesforce)
> with fixes for SOQL injection vulnerabilities and checkbox/field-type handling bugs in the query tools.

**Current version: 1.3.2** — fixes `Salesforce_CLI` sign-in with newer sf versions (sf 2.161 hides the access token in `sf org display`), with colored sf output, and on Windows. It also adds `SALESFORCE_TARGET_ORG` to pin a server entry to one org, and clearer sign-in errors. This builds on 1.3.1's `Access_Token` connection type and `SALESFORCE_API_VERSION` support, and 1.3.0's describe-result caching. See [CHANGELOG.md](./CHANGELOG.md) for full release history.

An MCP (Model Context Protocol) server implementation that integrates Claude with Salesforce, enabling natural language interactions with your Salesforce data and metadata. This server allows Claude to query, modify, and manage your Salesforce objects and records using everyday language.

## Features

* **Object and Field Management**: Create and modify custom objects and fields using natural language
* **Smart Object Search**: Find Salesforce objects using partial name matches
* **Detailed Schema Information**: Get comprehensive field and relationship details for any object
* **Flexible Data Queries**: Query records with relationship support and complex filters
* **Data Manipulation**: Insert, update, delete, and upsert records with ease
* **Cross-Object Search**: Search across multiple objects using SOSL
* **Apex Code Management**: Read, create, and update Apex classes and triggers
* **Intuitive Error Handling**: Clear feedback with Salesforce-specific error details
* **Switchable Authentication**: Supports multiple orgs. With Salesforce_CLI authentication, the server uses the org sf would use (your workspace's default org, or `SF_TARGET_ORG`), or the one you pin with `SALESFORCE_TARGET_ORG`.

## Installation

### Building from source (this fork)

```bash
git clone https://github.com/JuanusSmith/mcp-server-salesforce.git
cd mcp-server-salesforce
npm install
npm run build
```

> This fork isn't published to npm, so `npm install -g` won't get you the patched version — always build from source above. Verify the actual build output path (e.g. `dist/index.js`) matches what's referenced below before using these configs.

## Tools

### salesforce_search_objects
Search for standard and custom objects:
* Search by partial name matches
* Finds both standard and custom objects
* Example: "Find objects related to Account" will find Account, AccountHistory, etc.

### salesforce_describe_object
Get detailed object schema information:
* Field definitions and properties
* Relationship details
* Picklist values
* Example: "Show me all fields in the Account object"
* **Cached for 10 minutes per object** — repeat describes of the same object within that window are served from cache instead of hitting the Salesforce API again. Response text indicates whether a result came from cache or was freshly fetched.
* **`fields` (optional)**: Return only specific fields instead of the full object schema — useful for large objects like Account or Opportunity where you only need a handful of fields. Example: "Describe Account, just the Rating and Industry fields"
* **`forceRefresh` (optional)**: Skip the cache and fetch current metadata directly, overwriting any cached copy. Use right after changing schema (e.g., adding a field) mid-session. Example: "Describe Account, force refresh"

### salesforce_query_records
Query records with relationship support:
* Parent-to-child relationships
* Child-to-parent relationships
* Complex WHERE conditions
* Example: "Get all Accounts with their related Contacts"
* Note: For queries with GROUP BY or aggregate functions, use salesforce_aggregate_query

### salesforce_aggregate_query
Execute aggregate queries with GROUP BY:
* GROUP BY single or multiple fields
* Aggregate functions: COUNT, COUNT_DISTINCT, SUM, AVG, MIN, MAX
* HAVING clauses for filtering grouped results
* Date/time grouping functions
* Example: "Count opportunities by stage" or "Find accounts with more than 10 opportunities"

### salesforce_dml_records
Perform data operations:
* Insert new records
* Update existing records
* Delete records
* Upsert using external IDs
* Example: "Update status of multiple accounts"

### salesforce_manage_object
Create and modify custom objects:
* Create new custom objects
* Update object properties
* Configure sharing settings
* Example: "Create a Customer Feedback object"

### salesforce_manage_field
Manage object fields:
* Add new custom fields
* Modify field properties
* Create relationships
* Automatically grants Field Level Security to System Administrator by default
* Use `grantAccessTo` parameter to specify different profiles
* Example: "Add a Rating picklist field to Account"

### salesforce_manage_field_permissions
Manage Field Level Security (Field Permissions):
* Grant or revoke read/edit access to fields for specific profiles
* View current field permissions
* Bulk update permissions for multiple profiles
* Useful for managing permissions after field creation or for existing fields
* Example: "Grant System Administrator access to Custom_Field__c on Account"

### salesforce_search_all
Search across multiple objects:
* SOSL-based search
* Multiple object support
* Field snippets
* Example: "Search for 'cloud' across Accounts and Opportunities"

### salesforce_read_apex
Read Apex classes:
* Get full source code of specific classes
* List classes matching name patterns
* View class metadata (API version, status, etc.)
* Support for wildcards (* and ?) in name patterns
* Example: "Show me the AccountController class" or "Find all classes matching Account*Cont*"

### salesforce_write_apex
Create and update Apex classes:
* Create new Apex classes
* Update existing class implementations
* Specify API versions
* Example: "Create a new Apex class for handling account operations"

### salesforce_read_apex_trigger
Read Apex triggers:
* Get full source code of specific triggers
* List triggers matching name patterns
* View trigger metadata (API version, object, status, etc.)
* Support for wildcards (* and ?) in name patterns
* Example: "Show me the AccountTrigger" or "Find all triggers for Contact object"

### salesforce_write_apex_trigger
Create and update Apex triggers:
* Create new Apex triggers for specific objects
* Update existing trigger implementations
* Specify API versions and event operations
* Example: "Create a new trigger for the Account object" or "Update the Lead trigger"

### salesforce_execute_anonymous
Execute anonymous Apex code:
* Run Apex code without creating a permanent class
* View debug logs and execution results
* Useful for data operations not directly supported by other tools
* Example: "Execute Apex code to calculate account metrics" or "Run a script to update related records"

### salesforce_manage_debug_logs
Manage debug logs for Salesforce users:
* Enable debug logs for specific users
* Disable active debug log configurations
* Retrieve and view debug logs
* Configure log levels (NONE, ERROR, WARN, INFO, DEBUG, FINE, FINER, FINEST)
* Example: "Enable debug logs for user@example.com" or "Retrieve recent logs for an admin user"

## Setup

### Salesforce Authentication
You can connect to Salesforce using one of three authentication methods:

#### 1. Username/Password Authentication (Default)
1. Set up your Salesforce credentials
2. Get your security token (Reset from Salesforce Settings)

#### 2. OAuth 2.0 Client Credentials Flow
1. Create a Connected App in Salesforce
2. Enable OAuth settings and select "Client Credentials Flow"
3. Set appropriate scopes (typically "api" is sufficient)
4. Save the Client ID and Client Secret
5. **Important**: Note your instance URL (e.g., `https://your-domain.my.salesforce.com`) as it's required for authentication

#### 3. Salesforce CLI Authentication (Recommended for local/dev) (contribution by @andrea9293)
1. Install and authenticate Salesforce CLI (`sf`), for example with `sf org login web --alias myorg`.
2. Make sure your org is authenticated and accessible via `sf org display --json` in the root of your Salesforce project.
3. The server will automatically retrieve the access token and instance url using the CLI. With newer sf versions, which hide the token in `sf org display`, it gets the token with `sf org auth show-access-token` for the same org.
4. Optional: set `SALESFORCE_TARGET_ORG` to an sf username or alias to always use that org (see [Target Org](#optional-target-org-salesforce-cli-authentication)).

> **Finding sf on Windows:** the server looks in `C:\Program Files\sf\bin\sf.cmd` (and the x86 folder) before your PATH. If sf is installed elsewhere, set `SF_CLI_PATH` to the full path of `sf.cmd`.

> **Windows Store Claude Desktop:** PATH inheritance issues can break `Salesforce_CLI` auth in that environment.
> Use `User_Password` auth instead if you're running the Windows Store build.

### Usage with Claude Code

Since Claude Code runs from a terminal, it inherits your system PATH normally, so `Salesforce_CLI` auth works reliably here.

```bash
claude mcp add salesforce \
  --env SALESFORCE_CONNECTION_TYPE=Salesforce_CLI \
  --env SALESFORCE_TARGET_ORG=myorg \
  -- node /absolute/path/to/mcp-server-salesforce/dist/index.js
```

The `--env` options go before `--`; everything after `--` is the command that starts the server. Leave out `SALESFORCE_TARGET_ORG` to use whichever org sf would use (`SF_TARGET_ORG` or your `target-org` config). To give each org its own entry, add the server once per org under different names (for example `atom-sf` and `vfc-sf`), each with its own `SALESFORCE_TARGET_ORG`.

Verify the connection:
```bash
claude mcp list
```
`salesforce` should show as connected. Add `--scope user` instead of the default local scope if you want it available across all projects rather than just the current repo.

### Optional: Salesforce API Version

By default, the server uses the jsforce library's default Salesforce API version, which may be too old for newer standard objects (for example, `AccountPlan` requires API version 62.0+ and fails with `sObject type 'AccountPlan' is not supported`). Set the `SALESFORCE_API_VERSION` environment variable to pin a specific version with any authentication method:

```json
"env": {
  "SALESFORCE_CONNECTION_TYPE": "...",
  "SALESFORCE_API_VERSION": "62.0"
}
```

The value must look like `"62.0"` (major version dot minor version).

### Optional: Target Org (Salesforce CLI authentication)

With `Salesforce_CLI` authentication, the server signs in to whichever org sf would use: `SF_TARGET_ORG` in the server's environment, then the project's or the global `target-org` config. To pin a server entry to one org, set `SALESFORCE_TARGET_ORG` to an sf username or alias. It takes precedence over all of those:

```json
"env": {
  "SALESFORCE_CONNECTION_TYPE": "Salesforce_CLI",
  "SALESFORCE_TARGET_ORG": "my-uat-sandbox"
}
```

This is useful when you register one server per org (for example `atom-sf` and `vfc-sf`). The value may contain only letters, digits and `. @ + - _`.

> **Newer sf versions** (seen on 2.161) hide the access token in `sf org display`. The server detects this and gets the token with `sf org auth show-access-token` for the same org, so no setup change is needed.

### Usage with Claude Desktop

Add to your `claude_desktop_config.json`:

#### For Salesforce CLI Authentication:
```json
{
  "mcpServers": {
    "salesforce": {
      "command": "node",
      "args": ["C:\\path\\to\\mcp-server-salesforce\\dist\\index.js"],
      "env": {
        "SALESFORCE_CONNECTION_TYPE": "Salesforce_CLI"
      }
    }
  }
}
```

#### For Username/Password Authentication:
```json
{
  "mcpServers": {
    "salesforce": {
      "command": "node",
      "args": ["C:\\path\\to\\mcp-server-salesforce\\dist\\index.js"],
      "env": {
        "SALESFORCE_CONNECTION_TYPE": "User_Password",
        "SALESFORCE_USERNAME": "your_username",
        "SALESFORCE_PASSWORD": "your_password",
        "SALESFORCE_TOKEN": "your_security_token",
        "SALESFORCE_INSTANCE_URL": "org_url"        // Optional. Default value: https://login.salesforce.com
      }
    }
  }
}
```

#### For OAuth 2.0 Client Credentials Flow:
```json
{
  "mcpServers": {
    "salesforce": {
      "command": "node",
      "args": ["C:\\path\\to\\mcp-server-salesforce\\dist\\index.js"],
      "env": {
        "SALESFORCE_CONNECTION_TYPE": "OAuth_2.0_Client_Credentials",
        "SALESFORCE_CLIENT_ID": "your_client_id",
        "SALESFORCE_CLIENT_SECRET": "your_client_secret",
        "SALESFORCE_INSTANCE_URL": "https://your-domain.my.salesforce.com"  // REQUIRED: Must be your exact Salesforce instance URL
      }
    }
  }
}
```

> **Note**: For OAuth 2.0 Client Credentials Flow, the `SALESFORCE_INSTANCE_URL` must be your exact Salesforce instance URL (e.g., `https://your-domain.my.salesforce.com`). The token endpoint will be constructed as `<instance_url>/services/oauth2/token`.

#### For Direct Access Token Authentication:
```json
{
  "mcpServers": {
    "salesforce": {
      "command": "npx",
      "args": ["-y", "@tsmztech/mcp-server-salesforce"],
      "env": {
        "SALESFORCE_CONNECTION_TYPE": "Access_Token",
        "SALESFORCE_INSTANCE_URL": "https://your-domain.my.salesforce.com",
        "SALESFORCE_ACCESS_TOKEN": "your_access_token"
      }
    }
  }
}
```

> **Note**: Use `Access_Token` when the OAuth access token is provisioned by an external system (an SSO gateway, the SF CLI on another machine, a refresh-token-based proxy, etc.) and only the resulting access token + instance URL are available at runtime. The server skips the OAuth handshake and uses the provided token directly.

## Example Usage

### Searching Objects
```
"Find all objects related to Accounts"
"Show me objects that handle customer service"
"What objects are available for order management?"
```

### Getting Schema Information
```
"What fields are available in the Account object?"
"Show me the picklist values for Case Status"
"Describe the relationship fields in Opportunity"
```

### Querying Records
```
"Get all Accounts created this month"
"Show me high-priority Cases with their related Contacts"
"Find all Opportunities over $100k"
```

### Aggregate Queries
```
"Count opportunities by stage"
"Show me the total revenue by account"
"Find accounts with more than 10 opportunities"
"Calculate average deal size by sales rep and quarter"
"Get the number of cases by priority and status"
```

### Managing Custom Objects
```
"Create a Customer Feedback object"
"Add a Rating field to the Feedback object"
"Update sharing settings for the Service Request object"
```
Examples with Field Level Security:
```
# Default - grants access to System Administrator automatically
"Create a Status picklist field on Custom_Object__c"

# Custom profiles - grants access to specified profiles
"Create a Revenue currency field on Account and grant access to Sales User and Marketing User profiles"
```

### Managing Field Permissions
```
"Grant System Administrator access to Custom_Field__c on Account"
"Give read-only access to Rating__c field for Sales User profile"
"View which profiles have access to the Custom_Field__c"
"Revoke field access for specific profiles"
```

### Searching Across Objects
```
"Search for 'cloud' in Accounts and Opportunities"
"Find mentions of 'network issue' in Cases and Knowledge Articles"
"Search for customer name across all relevant objects"
```

### Managing Apex Code
```
"Show me all Apex classes with 'Controller' in the name"
"Get the full code for the AccountService class"
"Create a new Apex utility class for handling date operations"
"Update the LeadConverter class to add a new method"
```

### Managing Apex Triggers
```
"List all triggers for the Account object"
"Show me the code for the ContactTrigger"
"Create a new trigger for the Opportunity object"
"Update the Case trigger to handle after delete events"
```

### Executing Anonymous Apex Code
```
"Execute Apex code to calculate account metrics"
"Run a script to update related records"
"Execute a batch job to process large datasets"
```

### Managing Debug Logs
```
"Enable debug logs for user@example.com"
"Retrieve recent logs for an admin user"
"Disable debug logs for a specific user"
"Configure log level to DEBUG for a user"
```

## Troubleshooting

| Symptom | Likely fix |
|---|---|
| `! Needs authentication` in `claude mcp list` | Re-run `sf org login web`, session likely expired |
| Server won't start / immediate crash | Re-run `npm run build`, check Node version |
| Wrong org being queried | Check `SALESFORCE_TARGET_ORG` in the server's config, then `SF_TARGET_ORG` in its environment, then `sf config get target-org`, in that order |
| `The sf login for <org> has expired` | Run the `sf org login web --alias <org>` command the error gives |
| `No authorization information found for <org>` | The alias or username in `SALESFORCE_TARGET_ORG` isn't an sf login on this computer. Check `sf org list` |
| `Invalid SALESFORCE_TARGET_ORG` | Use only an sf username or alias: letters, digits and `. @ + - _` |
| `sf org display hid the access token, and "sf org auth show-access-token …" did not return one` | Update the Salesforce CLI (`sf update`), then run the quoted command yourself to see sf's error |
| `Failed to parse Salesforce CLI output` | Run `sf org display --json` yourself. If it prints anything other than JSON, fix that first (for example, an sf update prompt or a broken install) |
| Works in Claude Code but not Desktop (Windows Store) | Use `User_Password` auth, not `Salesforce_CLI` — PATH inheritance issue |

## Development

### Building from source
```bash
# Clone the repository
git clone https://github.com/JuanusSmith/mcp-server-salesforce.git

# Navigate to directory
cd mcp-server-salesforce

# Install dependencies
npm install

# Build the project
npm run build
```

## Contributing
Contributions are welcome! Feel free to submit a Pull Request.

## License
This project is licensed under the MIT License - see the [LICENSE](LICENSE) file for details.

## Issues and Support
If you encounter any issues or need support, please file an issue on the [GitHub repository](https://github.com/JuanusSmith/mcp-server-salesforce/issues).
