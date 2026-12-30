# Security

**No security professional has reviewed this software.** Keep it on a private network or VPN rather than the open internet.

## Reporting a problem

Please report security problems privately, not in a public issue.

On GitHub, open the **Security** tab of [evlamo/efficiency-ops-open](https://github.com/evlamo/efficiency-ops-open) and choose **Report a vulnerability**, or go straight to the [private report form](https://github.com/evlamo/efficiency-ops-open/security/advisories/new). You need a GitHub account.

Say what you did, what happened, and which version you used. Use made-up data. Never attach a real data file or backup.

This is a small project with one maintainer, so there is no promised response time and no bounty.

## Which version is covered

Only the newest version gets fixes.

## What matters most

These would be serious:

- reading or changing anything without signing in
- one company on a server seeing anything of another
- someone doing what their role does not allow, or a field worker receiving prices
- a request made by another website being accepted
- history that can be changed or removed through the app
- getting back in after access was turned off

## What it does and does not protect

[Running it for your own company](docs/self-hosting.md#what-protects-your-data-and-what-does-not) lists this in plain words. The short version: every request is checked on the server and passwords are stored hashed, but there is no second sign-in step, and the data file and backups are not encrypted.

The demo has no server and no sign-in. Its made-up company is kept in your browser, so do not type real customer data into it.
