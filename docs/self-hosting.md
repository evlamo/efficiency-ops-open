# Running it for your own company

You need Node 24.12 or newer and nothing else. There is no database to install and no secret key to create.

## Start

In the folder of this project:

```
npm start
```

The first time this downloads what the app needs, so it takes a little longer. Then it prints something like this:

```
.env not found. Continuing without it.
Data is kept in /srv/ops/data
Running at http://localhost:4360
Open it to set up your company. Setup code: 7KQM-2XRD
```

Open the address and type the setup code. The code makes sure that only someone who can see this window becomes the owner. After that you choose which modules to turn on.

Stop the server with Ctrl+C. Starting it again keeps everything.

## Add your team

1. Go to Settings, then People, and choose **Add a person**.
2. Choose **Sign-in link** next to their name, copy it, and send it to them yourself. This software sends no email.
3. The link works once, for three days. They choose their own password with it.

A forgotten password works the same way: make a new link. If the owner forgot theirs, run this on the server:

```
npm run reset-link -- owner@example.com
```

Turning off someone's access signs them out right away, and a sign-in link they have not used yet stops working.

## Let other computers reach it

At first only the computer it runs on can open it. To let phones and other computers in, put a proxy in front that adds HTTPS. Without HTTPS, others on the network can read passwords as they are sent.

With [Caddy](https://caddyserver.com), the whole proxy is this file:

```
ops.example.com {
	reverse_proxy 127.0.0.1:4360
}
```

Then copy `.env.example` to `.env`, and set:

```
PUBLIC_URL=https://ops.example.com
TRUST_PROXY=1
```

Restart the server afterwards.

## Settings

The server and all commands read these from `.env`.

| Name          | Without it  | What it does                                                                                                        |
| ------------- | ----------- | ------------------------------------------------------------------------------------------------------------------- |
| `PUBLIC_URL`  | empty       | The address people type, without a slash at the end. With `https:` the sign-in cookie is only ever sent over HTTPS. |
| `TRUST_PROXY` | off         | `1` when a proxy is in front. Turn it on only then, because otherwise visitors could make up their address.         |
| `HOST`        | `127.0.0.1` | Which network it listens on. `0.0.0.0` lets every computer that can reach this one in.                              |
| `PORT`        | `4360`      | The port it listens on.                                                                                             |
| `DATA_FOLDER` | `data`      | Where the data and the backups are kept.                                                                            |

## Backups

```
npm run backup
```

This saves a complete copy in `data/backups`, even while people are working. Backups are not automatic, and old copies are never deleted. Schedule this command to run every night, and **keep copies on another computer too**. A backup holds everything about your company, so store it as carefully as your books.

To restore a copy, stop the server first:

```
npm run restore -- data/backups/2026-03-10T21-00-00.000.db
```

The copy is checked before anything changes, and the data it replaces is kept in `data/backups` with `replaced` in its name. Everyone has to sign in again. People, passwords and access are as they were on the day of the copy, so check Settings, then People: someone who left since then may be active again.

## New versions

1. Run `npm run backup`.
2. Get the new version of this folder. Leave `data` and `.env` as they are.
3. Run `npm start`.

New fields are added automatically, after the server makes its own copy. If a version cannot read your data, it says so and stops without changing it.

## More than one company

One server can hold several companies that never see each other:

```
npm run add-company -- "Company" "Owner name" owner@example.com
```

It prints a sign-in link for the owner. With several companies the sign-in page shows no company name or logo, because it cannot know who is signing in. If each client should see their own brand there, run one server per client, each with its own `DATA_FOLDER` and `PORT`.

## What protects your data, and what does not

- The server checks every request: who is asking, whether the module is on, and whether their role allows it. Hiding a button is never the only protection.
- Passwords are stored as scrypt hashes. Sessions and links are stored as hashes too. A session ends after 12 hours without use, or after 14 days.
- Wrong passwords make the next try wait longer, up to 15 minutes. This is counted per email and network together, and per network.
- There is no second sign-in step such as a code on your phone.
- The data file is not encrypted. Anyone who can open files on the server can read it, so use disk encryption and keep the computer up to date.
- **No outside expert has checked the security of this software.** The checks we have are the tests in this folder. Think about that before you put it on the open internet. A private network or VPN is safer.

## When something is wrong

| What you see                                | What to do                                                                              |
| ------------------------------------------- | --------------------------------------------------------------------------------------- |
| `Unsupported engine`                        | Install Node 24.12 or newer.                                                            |
| `Port 4360 is in use`                       | It may already be running. Otherwise set another `PORT`.                                |
| `This request came from another website`    | Set `PUBLIC_URL` to exactly the address in your browser, and restart.                   |
| It asks for a setup code, but you have data | It looks in another folder. Compare the `Data is kept in` line with where your data is. |
| Someone has to wait after wrong passwords   | Wait, or restart the server, which forgets the count.                                   |
| `The server is running` during a restore    | Stop the server, then run the command again.                                            |
