---
title: Addresses, ports and errors
minutes: 13
summary: What "connection refused" and "timed out" really tell you.
quiz:
  - q: "\"Connection refused\" means that…"
    options:
      - the machine answered, but nothing listens on that port
      - a firewall threw the packets away
      - the DNS name does not exist
      - the password is wrong
    why: Refused is a clear answer from the other machine. A firewall that drops packets gives no answer at all, so you see a timeout.
  - q: Your app in a container listens on 127.0.0.1:8080. Why can nobody reach it from outside?
    options:
      - 127.0.0.1 accepts connections only from inside the same container
      - Containers cannot use port 8080
      - Port 8080 needs HTTPS
      - The container needs a public IP address
    why: Every container has its own loopback address. To accept connections from outside, listen on 0.0.0.0, which means all addresses. Spring Boot does that by default.
  - q: How many addresses are in 10.20.1.0/24?
    options:
      - "256"
      - "24"
      - "65536"
      - "1024"
    why: /24 fixes the first 24 of 32 bits. 8 bits are left, and 2 to the power of 8 is 256. A /16 has 65536.
---

As a backend engineer you know HTTP. In production, most problems are one level lower: the request never arrives. Then the exact words of the error are your best clue.

## Address and port

An **IP address** finds the machine, and a **port** finds the process on it. `10.20.1.15:8080` is a full destination.

Some addresses have a special meaning:

| Address | Meaning |
| --- | --- |
| `127.0.0.1`, `localhost` | This machine only (or this container only) |
| `0.0.0.0` | When you listen: all addresses of this machine |
| `10.0.0.0/8`, `172.16.0.0/12`, `192.168.0.0/16` | Private networks. Not reachable from the internet |

The number after the slash says how many bits are fixed (**CIDR**). `/16` leaves 16 bits free, which gives 65,536 addresses. `/24` gives 256, and `/32` is exactly one address. You will choose such ranges when you create a cloud network.

## What the error tells you

To open a TCP connection, your machine sends SYN, the server answers SYN-ACK, and your machine sends ACK. Three things can happen:

| Error | What happened | Where to look |
| --- | --- | --- |
| Connection **refused** | The machine is there, but no process listens on the port | Is the app running? Right port? Does it listen only on `127.0.0.1`? |
| Connection **timed out** | No answer at all | Firewall, security group, wrong IP, machine is off |
| Connection **reset** | It was open and the other side cut it | The process crashed, or a proxy or load balancer closed it |

Remember it like this: *refused* is somebody who says no, *timeout* is silence. In a cloud, silence is nearly always a security group.

## Tools, from the bottom up

```bash
ip addr                       # which addresses do I have
ping 10.20.1.15               # does the machine answer (often blocked, so silence proves nothing)
nc -vz 10.20.1.15 5432        # can I open a connection to this port
sudo ss -ltnp                 # what listens here, on which address
curl -v http://10.20.1.15:8080/actuator/health   # the full HTTP exchange
```

`nc -vz host port` is the tool you will use most. It separates "network problem" from "application problem" in one second.

## Look at the listen address

```text
LISTEN 0 100 127.0.0.1:8080  0.0.0.0:*  users:(("java",...))   <- only local connections
LISTEN 0 100         *:8080        *:*  users:(("java",...))   <- everybody can connect
```

"It works with curl on the server, but not from my laptop" is this problem, or a firewall.

## Timeouts are your job

A call without a timeout waits for as long as the other side is silent. While it waits, it holds a thread and perhaps a database connection. When enough calls wait, your healthy service is down because of somebody else's. So set two timeouts on every client: **connect** (short, 1 or 2 seconds) and **read** (what the user can accept).

```yaml
spring:
  http:
    clients:
      connect-timeout: 2s
      read-timeout: 5s
```

> **Watch out.** Retries make overload worse. If you retry, do it only for requests that are safe to repeat, wait longer each time, add some randomness and stop after a few attempts.

## Try it

1. With `orders-api` running, use `nc -vz localhost 8080`. Then stop the app and try again. Which error?
2. Try `curl --connect-timeout 3 http://10.255.255.1`. Nothing lives there. Which error is it this time?
3. Start the app with `SERVER_ADDRESS=127.0.0.1 ./mvnw spring-boot:run` and compare the output of `ss -ltn` with a normal start.
