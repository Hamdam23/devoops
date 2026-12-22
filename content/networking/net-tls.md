---
title: HTTPS and certificates
minutes: 12
summary: What TLS proves, how to get a certificate for free, and how to debug the errors.
quiz:
  - q: A Java client fails with "PKIX path building failed", but the browser is happy. What is the usual cause?
    options:
      - The server does not send the intermediate certificate
      - The server uses HTTP/2
      - The certificate has expired
      - The client has no internet connection
    why: Browsers can often find a missing intermediate certificate on their own, Java does not. Send the full chain. An expired certificate would fail in the browser too.
  - q: What does a certificate prove?
    options:
      - The server controls the domain name in the certificate
      - The company behind the site is honest
      - The server has no security holes
      - The API needs a login
    why: The certificate authority checked control of the domain. A phishing site can have a valid certificate for its own domain.
  - q: Let's Encrypt certificates are valid for 90 days or less. How do you handle that?
    options:
      - Renew automatically, and alert if the expiry date comes too close
      - Put a reminder into the calendar
      - Buy a certificate that is valid for ten years
      - Turn off TLS for internal calls
    why: Lifetimes are getting shorter for everybody, so manual renewal does not work for long. Automation can also break silently, which is why you alert on the expiry date itself.
---

HTTPS is HTTP inside TLS. TLS gives you three things: nobody can read the traffic, nobody can change it, and you talk to the real owner of the name. The third one is where the errors come from.

## How trust works

A **certificate** says "this public key belongs to `api.example.com`", and it is signed by a **certificate authority** (CA). Your machine has a list of about 150 CAs that it trusts.

The CA does not sign with its main key directly. There is a chain:

```text
root CA  (in the trust store of your machine)
  └─ intermediate CA  (the server must send this one)
       └─ api.example.com  (the server sends this one)
```

If the server forgets the intermediate certificate, some clients work and others fail. For this reason you configure the file that is usually called `fullchain.pem`, not only `cert.pem`.

## Get a certificate

[Let's Encrypt](https://letsencrypt.org/) gives certificates for free, through a protocol called ACME. The tool proves that you control the domain, either by answering a request on port 80 or by adding a DNS record. On one server with nginx:

```bash
sudo certbot --nginx -d orders.example.com
```

Certbot changes the nginx configuration and installs a timer for the renewal. Some web servers, for example Caddy, do all of this by themselves. In a cloud, the load balancer can hold the certificate, and in Kubernetes a tool called cert-manager does the work.

The point where HTTPS ends and plain HTTP starts is called **TLS termination**. Usually that is your reverse proxy or load balancer, and your app speaks plain HTTP behind it.

## Tell the app about it

Then your app believes that every request came with `http://`, and it creates wrong redirects. The proxy sends the truth in headers such as `X-Forwarded-Proto`, and you must tell Spring to use them:

```yaml
server:
  forward-headers-strategy: framework
```

Do this only when a proxy that you control sets these headers. Otherwise any client can invent them.

## Look at a certificate

```bash
curl -vI https://example.com 2>&1 | grep -E 'subject|issuer|expire'
```

```bash
openssl s_client -connect example.com:443 -servername example.com </dev/null 2>/dev/null \
  | openssl x509 -noout -subject -issuer -dates -ext subjectAltName
```

| Error | Meaning |
| --- | --- |
| `certificate has expired` | Renewal failed. Also check the clock of the machine |
| `no alternative certificate subject name matches` | The certificate is for another name |
| `unable to get local issuer certificate`, `PKIX path building failed` | The chain is incomplete, or an internal CA is missing in the trust store |

> **Watch out.** `curl -k` and "trust all certificates" code turn off the check, and then anybody in the middle can read the traffic. Use `-k` to look at a problem for a minute, never as the solution.

## Try it

1. Run the `openssl` command for three sites you use and find the expiry dates.
2. Visit [badssl.com](https://badssl.com/) and call its broken examples with `curl`. Match each error to the table above.
