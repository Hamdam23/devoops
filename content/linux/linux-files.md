---
title: Files and permissions
minutes: 14
summary: Where things live on a server, and how to read the letters in ls -l.
quiz:
  - q: "A file shows -rw-r----- 1 root orders. Who can read it?"
    options:
      - root, and members of the group orders
      - Everybody
      - Only root
      - Only members of the group orders
    why: The first three letters are for the owner (rw-), the next three for the group (r--), the last three for everybody else (---). The owner root and the group orders can read.
  - q: A Java process gets "Permission denied" for /etc/orders-api/application.yaml. What is the best fix?
    options:
      - Give the group of the service read permission on that file
      - chmod 777 on the file
      - Run the service as root
      - Move the file to /tmp
    why: Give the smallest permission that works. 777 lets every user read and change your database password, and a service that runs as root turns a small bug into a full takeover.
  - q: What does the x permission mean on a directory?
    options:
      - You may enter it and reach the files inside
      - You may run all files inside
      - You may list its content
      - You may delete the directory
    why: On directories, r lets you list names, w lets you add and remove entries, and x lets you pass through. Without x on every directory of the path you cannot open the file, whatever its own permissions are.
---

Your service will run on Linux: a virtual machine, a container or a Kubernetes node. When it fails at night, you get a shell and nothing else. This module is about being calm in that moment.

## Where things are

Linux has one tree that starts at `/`. You need only a few places:

| Path | What is there |
| --- | --- |
| `/etc` | Configuration, as text files |
| `/var/log` | Logs |
| `/var/lib` | Data that services keep, such as databases and Docker images |
| `/opt` | Software that you install by hand, for example your jar |
| `/home/you` | Your files. `~` is a shortcut for it |
| `/tmp` | Temporary files. Do not keep anything here |
| `/proc` | Not real files: a view into the running kernel and its processes |

Moving around:

```bash
pwd                      # where am I
cd /var/log              # go there
ls -lah                  # list: long, all (also hidden), human-readable sizes
cat app.log              # print a whole file
less app.log             # read a big file. / searches, q quits
tail -f app.log          # follow new lines as they arrive
find /etc -name '*.conf' # search by name
```

## Reading ls -l

```text
-rw-r-----  1 root  orders   214 Dec 20 10:14 /etc/orders-api/application.yaml
│└┬┘└┬┘└┬┘    │     │
│ │  │  │     │     └ group
│ │  │  │     └ owner
│ │  │  └ everybody else: nothing
│ │  └ group: read
│ └ owner: read, write
└ "-" is a file, "d" is a directory, "l" is a link
```

`r` is read, `w` is write, `x` is execute. In numbers, r=4, w=2, x=1, and you add them. So `rw-r-----` is `640`.

```bash
sudo chown root:orders /etc/orders-api/application.yaml   # set owner and group
sudo chmod 640 /etc/orders-api/application.yaml           # rw for owner, r for group
chmod +x deploy.sh                           # make a script runnable
```

Common values: `644` for normal files, `600` for private keys, `640` for configuration with secrets, `755` for directories and scripts.

## root and sudo

`root` may do everything. You work as a normal user and put `sudo` in front of the few commands that need more. Services get their own user with almost no rights:

```bash
sudo useradd --system --shell /usr/sbin/nologin orders
```

If somebody breaks into `orders-api`, they are now the user `orders`. They can read what this user can read, and that is why permissions on files matter.

> **Watch out.** `chmod 777` makes an error disappear and creates a security problem in its place. When you want to type it, stop and ask which user needs which right.

## Finding the reason for "Permission denied"

Ask in this order:

1. Which user runs the process? `ps -o user= -p PID`, or look at `User=` in the service file.
2. What are the rights on the file? `ls -l /path/file`
3. Can this user pass through each directory? `namei -l /path/file` shows the rights of the whole path at once.

You can test it as that user:

```bash
sudo -u orders cat /etc/orders-api/application.yaml
```

## Try it

1. In your home directory create `secret.txt`, set it to `600`, and check with `ls -l`.
2. Remove all your own rights with `chmod 000 secret.txt` and try to read it. Then read it with `sudo`. Why does that work?
3. Do the drills [Find the log](#drill-first-login) and [Permission denied](#drill-permission-denied).
