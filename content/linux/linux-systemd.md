---
title: Services with systemd
minutes: 14
summary: Keep your app running after you log out, after a crash and after a reboot.
quiz:
  - q: You changed a .service file. What must you run before systemctl restart?
    options:
      - systemctl daemon-reload
      - systemctl enable
      - reboot
      - Nothing, restart reads the file again
    why: systemd keeps unit files in memory. daemon-reload makes it read them again. Without it, restart uses the old version of the file.
  - q: What is the difference between start and enable?
    options:
      - start runs the service now, enable makes it start at boot
      - They are the same
      - enable runs the service now, start makes it start at boot
      - start is for users, enable is for root
    why: A service that you only started is gone after the next reboot. enable --now does both at once.
  - q: The unit has SuccessExitStatus=143. Why?
    options:
      - A JVM exits with 143 after a normal stop, and systemd should not call that a failure
      - 143 is the port that systemd uses
      - It makes the service restart faster
      - Java needs 143 MB of memory
    why: systemd stops the app with SIGTERM, and the JVM then ends with 128 + 15 = 143. Without this line every normal stop looks like a failure.
---

If you start `java -jar app.jar` in an SSH session and log out, the app stops with you. On a server you want something that starts the app at boot, restarts it after a crash and collects its logs. On nearly every Linux distribution that is **systemd**.

## Working with services

```bash
systemctl status orders-api        # running? since when? last log lines
sudo systemctl start orders-api
sudo systemctl stop orders-api
sudo systemctl restart orders-api
sudo systemctl enable --now orders-api   # start now and at every boot
systemctl --failed                 # everything that is broken right now
```

`systemctl status` should be the first thing you type on a server with a sick service. It shows the state, the main process and the last lines of the log on one screen.

## Writing a unit file

The complete file is `labs/solutions/server/orders-api.service`. These are the parts that matter:

```ini
[Unit]
Description=Orders API
Wants=network-online.target
After=network-online.target

[Service]
User=orders
EnvironmentFile=/etc/orders-api/env
ExecStart=/usr/bin/java -XX:MaxRAMPercentage=60 -jar /opt/orders-api/orders-api.jar
Restart=on-failure
RestartSec=5
TimeoutStopSec=30
SuccessExitStatus=143

[Install]
WantedBy=multi-user.target
```

- `User=orders`: do not run as root.
- `EnvironmentFile`: one `KEY=value` per line. This is where `DB_URL` and `DB_PASSWORD` go. systemd reads this file as root *before* it switches to the user `orders`, so it can belong to root with the rights `600`.
- `Restart=on-failure`: restart after a crash, but not after a normal stop.
- `TimeoutStopSec`: how long systemd waits after SIGTERM before it sends SIGKILL. It must be longer than your graceful shutdown.
- `WantedBy`: what `enable` connects the service to. `multi-user.target` means "normal boot".

Put the file into `/etc/systemd/system/`, then:

```bash
sudo systemctl daemon-reload
sudo systemctl enable --now orders-api
```

## Reading the logs

systemd catches everything your app prints and stores it in the **journal**:

```bash
journalctl -u orders-api -n 100          # last 100 lines
journalctl -u orders-api -f              # follow
journalctl -u orders-api --since "10 min ago"
journalctl -u orders-api -p err          # only errors, if the app sets priorities
journalctl -u orders-api -b -1           # from before the last reboot
```

So your app does not need to write log files at all. Print to standard output and let the platform collect it. Docker and Kubernetes work in the same way.

> **Watch out.** A service that crashes at once and restarts every 5 seconds looks "active" if you check at the right moment. Look at the uptime in `systemctl status`: `active (running) since ... 3s ago` is suspicious.

## When the disk is full

Old logs are the usual reason. Check from the top and go down:

```bash
df -h                                   # which disk is full
sudo du -xh --max-depth=1 /var | sort -h # which directory
sudo journalctl --vacuum-size=500M      # shrink the journal
```

If you delete a big log file while a process still writes to it, the space does **not** come back until that process closes the file. Empty it with `truncate -s 0 file.log` instead, or restart the service.

## Try it

1. If you have a Linux machine or WSL with systemd, build the jar, create the user `orders`, and run the service with the unit file from the labs.
2. Kill it with `sudo kill -9 PID` and watch systemd start it again: `journalctl -u orders-api -f`.
3. Solve the drill [Disk full](#drill-disk-full).
