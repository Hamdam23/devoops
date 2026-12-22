---
title: SSH and remote servers
minutes: 11
summary: Log in with keys, copy files, and reach a private database through a tunnel.
quiz:
  - q: Which file do you copy to the server so that you can log in?
    options:
      - The public key, id_ed25519.pub
      - The private key, id_ed25519
      - Both
      - Neither, only the password
    why: The public key is safe to give away. The private key never leaves your machine. Whoever has it can log in as you.
  - q: The database accepts connections only from the server. How can you query it from your laptop?
    options:
      - With an SSH tunnel, ssh -L 5433:db-host:5432 server
      - Open port 5432 to the internet for a few minutes
      - Copy the database to your laptop
      - It is not possible
    why: The tunnel sends traffic for your local port 5433 through the SSH connection. The database sees a connection from the server. Open database ports are found by scanners within minutes.
  - q: ssh says "WARNING REMOTE HOST IDENTIFICATION HAS CHANGED". What should you do?
    options:
      - Find out why the key changed before you connect
      - Delete the known_hosts file and connect
      - Use another port
      - Ignore it, it is only a warning
    why: The server has another identity than last time. Often it was simply recreated, but it can also be somebody in the middle. Ask first, then remove only that one entry with ssh-keygen -R host.
---

SSH gives you an encrypted shell on another machine. Even if your company uses Kubernetes and nobody logs in to servers any more, SSH keys are also how Git, Ansible and many deploy tools prove who you are.

## Keys

A key pair has two halves. The **private key** stays on your machine. The **public key** goes to every server that should let you in. The server checks that you hold the private half, and the key itself is never sent.

```bash
ssh-keygen -t ed25519 -C "laptop"        # create a pair. Set a passphrase
ssh-copy-id deploy@203.0.113.10          # append the public key on the server
ssh deploy@203.0.113.10                  # log in
```

On the server your public key is a line in `~/.ssh/authorized_keys`. If the rights on that file or directory are too open, SSH refuses to use it: the directory needs `700`, the file `600`.

## Save typing with a config file

`~/.ssh/config`:

```text
Host orders-staging
    HostName 203.0.113.10
    User deploy
    IdentityFile ~/.ssh/id_ed25519
```

Now `ssh orders-staging` works, and so do `scp` and `rsync` with that name.

## Copy files and run commands

```bash
scp target/orders-api.jar orders-staging:/tmp/
rsync -avz ./config/ orders-staging:/opt/orders-api/config/   # copies only differences
ssh orders-staging 'systemctl status orders-api'              # one command, no shell
```

## Tunnels

The database sits in a private network, and only the app server can reach it. That is correct, and you should not change it for a quick look. Go *through* the server:

```bash
ssh -N -L 5433:db.internal:5432 orders-staging
```

Read it like this: "my port 5433 leads to `db.internal:5432`, as seen from `orders-staging`". Now connect your database tool to `localhost:5433`.

The same trick opens an internal web page, for example Grafana: `ssh -N -L 3000:localhost:3000 orders-staging`.

## Making a server safer

In `/etc/ssh/sshd_config`:

```text
PasswordAuthentication no
PermitRootLogin no
```

Reload with `sudo systemctl reload ssh` (the service is called `sshd` on some distributions). Then **open a second terminal and test the login before you close the first one**. If you locked yourself out, the first session is your way back.

A server on the internet gets login attempts from bots all day. With passwords turned off, they are only noise in the log.

> **Watch out.** Do not share one key for the whole team, and do not put a private key into a repository or a chat. One key per person means that you can remove one person.

## Where this is going

Cloud providers now offer logins without open SSH ports: AWS Session Manager, for example, uses your cloud identity instead of a key. The Terraform code in this course uses it. Tunnels and the idea of public and private keys stay the same.

## Try it

1. Create a key, add the public half to your GitHub account and run `ssh -T git@github.com`.
2. If you have a small server or a second machine, write a config entry for it and open a tunnel to any port on it.
