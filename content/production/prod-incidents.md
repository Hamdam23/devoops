---
title: Incidents
minutes: 12
summary: What to do in the first ten minutes, and how to learn from it afterwards.
quiz:
  - q: The error rate jumped five minutes after a deploy. What do you do first?
    options:
      - Roll back
      - Read the diff of the deploy
      - Add more servers
      - Write the postmortem
    why: Stop the damage first. The connection in time is reason enough, you do not need a proof. If the rollback does not help, you have learned something in two minutes.
  - q: In a larger incident, what does the incident lead do?
    options:
      - Coordinates and decides, and does not debug
      - Fixes the problem alone
      - Looks for the person who caused it
      - Writes to each customer
    why: Somebody needs to keep the overview. As soon as the lead looks into log files, nobody knows any more who is doing what.
  - q: What makes a postmortem "blameless"?
    options:
      - It asks why the action seemed right at the time, and what in the system allowed the damage
      - It leaves out what people did
      - It is not published
      - It says that nobody could do anything about it
    why: Next time somebody else makes the same mistake. If people fear punishment, they hide details, and you fix the wrong thing.
---

It is 02:40, and your phone rings: *OrdersHighErrorRate*. In this moment nobody thinks clearly. So you need a plan that you decided on before.

## The first ten minutes

1. **Take it.** Confirm the alert, so that everybody knows that somebody is on it.
2. **How bad is it?** Look at the dashboard. How many users, which function, since when?
3. **What changed?** A deploy, a configuration, a feature flag, a certificate, a traffic peak. Most incidents come after a change.
4. **Stop the damage.** Go back to the old version, turn the flag off, move traffic away, add capacity. This is *not* the time for the real cause.
5. **Say something.** One sentence to the others: "Orders are failing for about 10% of users since 02:31. We are rolling back. Next update in 15 minutes."

Get help early. Nobody has ever been criticised for calling a colleague ten minutes too soon.

## Roles

For a small problem, one person is enough. As soon as three people are involved, share the work:

- **Lead**: keeps the overview, decides, does not touch the keyboard.
- **Operations**: works on the system. Only these people change something, and they say it before they do it.
- **Communication**: informs users, support and the management, so that the others have quiet.

Write everything into one channel, with the time. Later this is your timeline for free.

## Finding the cause

When the damage is stopped, work like a scientist and not like a gambler:

1. Write down what you *know*, not what you think.
2. Make one guess that explains all of it.
3. Think of a test that could prove it wrong.
4. Change one thing at a time. And undo it if it did not help.

You practise exactly this in the [drills](#drills).

## The postmortem

In the days after it, write one to two pages:

```text
Summary       What happened, in three sentences that everybody understands
Impact        How many users, how long, what it cost
Timeline      02:31 deploy · 02:36 alert · 02:44 rollback · 02:47 recovered
Causes        Why it happened. Usually several things came together
What helped   And what made it slower
Actions       Few, with a name and a date
```

**Blameless** does not mean that nobody did anything. It means that "Amina ran the wrong command" is not the end of the analysis but the start. Why was it possible to run it on production? Why did it look right? Why did nothing stop it?

Good actions change the system: "the script asks for the name of the environment". Bad actions change nothing: "be more careful".

## On call

If you own a service, you share the duty of being available. It is bearable under some conditions: at least five or six people take turns, each alert has a runbook, nights with calls are made up for, and the team has time to fix the causes. An on-call duty that wakes people every night is a bug, and it belongs at the top of the backlog.

> **Watch out.** "Human error" is never a root cause. People make mistakes all the time, and a good system survives them.

## Try it

1. Choose one [drill](#drills) that you have not done yet, set a timer for 15 minutes and write a timeline while you work. Then write a postmortem of half a page.
2. Read a real one. Many companies publish theirs, and there is [a big collection on GitHub](https://github.com/danluu/post-mortems).
3. Write a runbook for the alert `OrdersHighErrorRate`: what to check, how to go back, whom to call.
