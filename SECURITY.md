# Security policy

## Report a problem

Report a security problem [in private on GitHub](https://github.com/s-kris/transfuse/security/advisories/new). Please don't open a public issue for it.

Include:

1. The version of Transfuse, and your system.
2. The steps to repeat the problem, with a sample file or request if you have one.
3. What someone could do with it.

Remove real passwords and tokens from anything you send.

## Supported versions

Security fixes go into the [newest release](https://github.com/s-kris/transfuse/releases/latest). Older versions don't get them, so update first and check that the problem is still there.

## What to report

Examples of security problems:

- A file you import, or a reply from a server, makes the app crash, run code, or read or write files it shouldn't.
- A script in a collection runs before you turn scripts on for that collection, or opens files.
- An AI tool can read a password or token that the app should hide.
- A password or token ends up in a file you share, when the app should leave it out.

Transfuse keeps your requests in plain text files, and also the passwords and tokens you type. Another program on your computer that can read your files can read them too. This is how the app works, so it is not a security problem by itself.
