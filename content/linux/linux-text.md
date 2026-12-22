---
title: Reading logs with pipes
minutes: 15
summary: Turn a million log lines into an answer with grep, awk, sort and uniq.
quiz:
  - q: What does sort | uniq -c | sort -rn give you?
    options:
      - Each different line with its count, most frequent first
      - Only the lines that appear once
      - All lines in alphabetical order
      - The number of lines in total
    why: uniq counts only neighbouring equal lines, so the first sort puts equal lines together. The second sort orders the counts as numbers, from high to low.
  - q: You want errors from a live log, with the 20 lines of stack trace after each one. Which command fits?
    options:
      - "tail -f app.log | grep -A 20 ERROR"
      - "cat app.log | grep -v ERROR"
      - "head -20 app.log"
      - "grep -c ERROR app.log"
    why: tail -f follows the file and grep -A 20 prints 20 lines after each match. -v would hide the errors, and -c prints only how many there are.
  - q: "What does 2>&1 do in java -jar app.jar > app.log 2>&1?"
    options:
      - Sends error output to the same place as normal output
      - Runs the command two times
      - Hides all errors
      - Appends to the file instead of replacing it
    why: Stream 1 is normal output and stream 2 is error output. The order matters. First stream 1 goes to the file, then stream 2 goes to where stream 1 points. Appending would be >>.
---

Linux tools are small, and each does one thing. A pipe `|` sends the output of one to the input of the next. If you know Java streams, you already know the idea: `grep` is `filter`, `awk` is `map`, `sort | uniq -c` is `groupingBy(counting())`.

## The tools

```bash
grep ERROR app.log            # lines that contain ERROR
grep -i timeout app.log       # ignore upper and lower case
grep -v health access.log     # lines that do NOT contain health
grep -c ERROR app.log         # only the number of matches
grep -A 20 Exception app.log  # each match and 20 lines after it
grep -rn DB_URL /etc          # search all files in a directory, with line numbers

head -5 app.log               # first 5 lines
tail -100 app.log             # last 100 lines
tail -f app.log               # follow new lines
wc -l app.log                 # count lines
cut -d' ' -f1 access.log      # first field, separated by a space
awk '{print $7}' access.log   # seventh column
sort, uniq -c, sort -rn       # group and count
```

## A real question

Users say "the shop is slow and sometimes broken". You have an access log from nginx:

```text
10.0.3.17 - - [20/Dec/2026:10:14:07 +0000] "GET /api/orders/118 HTTP/1.1" 200 512 0.021
10.0.3.44 - - [20/Dec/2026:10:14:07 +0000] "POST /api/payments HTTP/1.1" 500 87 3.004
```

If you split at spaces, column 1 is the client, 7 the path, 9 the status, 10 the size and 11 the time in seconds. (nginx does not log the time by default. Here somebody added it to the log format.)

**How bad is it?** Count the answers by status:

```bash
awk '{print $9}' access.log | sort | uniq -c | sort -rn
```

```text
  48211 200
   1920 500
    311 404
```

**Where?** Take only the 500s, and count by path:

```bash
awk '$9 == 500 {print $7}' access.log | sort | uniq -c | sort -rn | head
```

**Is it slow too?** Paths with more than two seconds:

```bash
awk '$11 > 2 {print $7, $11}' access.log | sort -k2 -rn | head
```

In one minute, "sometimes broken" became "`POST /api/payments` fails after 3 seconds". That smells like a timeout to another service. Build pipes like this step by step: run the first command, look, add the next.

## JSON logs

Many services log one JSON object per line. Use `jq`:

```bash
jq -r 'select(.level == "ERROR") | .message' app.json.log | sort | uniq -c | sort -rn
```

## Redirecting

```bash
command > file        # write output to a file, replace what was there
command >> file       # append
command 2> errors.txt # only the error stream
command > all.txt 2>&1  # both
command 2>/dev/null   # throw errors away
```

> **Watch out.** `cat hugefile | grep x` works, but `grep x hugefile` is shorter and faster. And never open a 20 GB log in an editor on a production server: it can use all the memory of the machine. Use `less`.

## Try it

1. Solve the drill [Which endpoint fails?](#drill-log-hunt). It uses the exact log format above.
2. On your own machine, find the ten commands you use most: `history | awk '{print $2}' | sort | uniq -c | sort -rn | head`
