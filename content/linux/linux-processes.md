---
title: Processes, signals and ports
minutes: 14
summary: See what runs, stop it politely, and find out who took port 8080.
quiz:
  - q: Why should you try kill PID before kill -9 PID?
    options:
      - Plain kill lets the app finish its requests and close its connections
      - kill -9 needs a restart of the server
      - kill -9 works only on Java processes
      - Plain kill is faster
    why: Plain kill sends SIGTERM, which the app can handle. SIGKILL (9) cannot be caught, so running requests are cut off and nothing is cleaned up.
  - q: A container stopped with exit code 137. What does that tell you?
    options:
      - It was killed with SIGKILL, often because it used too much memory
      - The app could not find a file
      - It stopped cleanly after SIGTERM
      - Port 137 was already used
    why: Codes above 128 mean "ended by signal". 137 - 128 = 9, which is SIGKILL. The kernel uses it when memory runs out. A clean stop of a JVM after SIGTERM is 143, because 143 - 128 = 15.
  - q: Which command shows the process that listens on port 8080?
    options:
      - sudo ss -ltnp
      - ps aux
      - df -h
      - systemctl status 8080
    why: "ss lists sockets: -l listening, -t TCP, -n numbers instead of names, -p the process. ps shows processes but not their ports."
---

A process is a running program. It has a number (PID), a user, a parent, memory and open files. Your whole Spring Boot app is one process with many threads.

## What is running?

```bash
ps aux | grep java     # all processes, filtered
top                    # live view, sorted by CPU. Press M for memory, q to quit
free -h                # memory of the machine
uptime                 # load average for the last 1, 5 and 15 minutes
```

**Load average** is the number of processes that want to run or wait for the disk. Compare it with the number of CPU cores (`nproc`). A load of 4 is fine on 8 cores and a queue on 2.

In `free -h`, look at the column **available**, not at **free**. Linux uses spare memory as disk cache and gives it back when an app needs it, so a low "free" number is normal.

## Signals: asking and forcing

You do not stop a process directly. You send it a signal:

| Signal | Sent by | Meaning |
| --- | --- | --- |
| `SIGTERM` (15) | `kill PID`, `docker stop`, Kubernetes, systemd | Please stop. The app may clean up first |
| `SIGINT` (2) | Ctrl+C | The same idea, from the keyboard |
| `SIGKILL` (9) | `kill -9 PID`, the kernel when memory runs out | Stop now. The app does not get a chance |

Every deploy sends SIGTERM to the old version of your service. When Spring Boot receives it, it stops taking new requests, finishes the running ones and exits. That is called **graceful shutdown**. It has been the default since Spring Boot 3.4, and `spring.lifecycle.timeout-per-shutdown-phase` sets how long it waits.

The exit code tells you how a process ended. `echo $?` shows the last one:

- `0`: success
- `1` to `127`: the program itself reported a problem
- `137`: 128 + 9, killed by force. Think of memory first
- `143`: 128 + 15, stopped after SIGTERM. Normal for a JVM

## Ports

To accept connections, a process **listens** on a port. Only one process can listen on the same address and port. The second one fails:

```text
Web server failed to start. Port 8080 was already in use.
```

Find out who has it:

```bash
sudo ss -ltnp
```

```text
State   Recv-Q  Send-Q   Local Address:Port   Peer Address:Port  Process
LISTEN  0       128            0.0.0.0:22          0.0.0.0:*      users:(("sshd",pid=702,fd=3))
LISTEN  0       100                  *:8080              *:*      users:(("java",pid=2417,fd=19))
```

On macOS use `lsof -iTCP -sTCP:LISTEN -n -P`.

Now look at process 2417 before you do anything. `ps -fp 2417` shows its start time and full command. Is it an old copy of your app, or another team's service? Killing first and asking later is how one incident becomes two.

> **Watch out.** Ports below 1024, such as 80 and 443, need special rights. Let your app listen on 8080 and put a reverse proxy in front of it.

## Try it

1. Start `orders-api`, find its PID and send it `kill PID`. Read the last log lines: you should see the graceful shutdown.
2. Start it again and use `kill -9 PID`. Compare the logs.
3. Solve the [port conflict drill](#drill-port-conflict).
