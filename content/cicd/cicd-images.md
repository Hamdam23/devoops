---
title: Build and publish images
minutes: 13
summary: After each merge, push an image that carries the commit in its name.
quiz:
  - q: Which tag is best for finding out what runs in production?
    options:
      - The commit hash
      - latest
      - The name of the branch
      - The date
    why: The hash leads to exactly one state of the code. The other names either move or say nothing about the content.
  - q: Why does the image job run only on main and not for pull requests?
    options:
      - Pull requests can come from strangers, and only merged code should get into the registry
      - Pull requests cannot build images
      - Images are only allowed on main
      - The tests need the image
    why: Code in a pull request is not reviewed yet. It should not get a token that can publish. You can still build the image in a pull request without pushing it, to check the Dockerfile.
  - q: What is a digest?
    options:
      - A hash of the image content that always means exactly the same image
      - A summary of the build log
      - Another word for a tag
      - The size of the image
    why: A tag is a pointer that can move. A digest cannot, which is why careful deploys use image@sha256:....
---

The tests are green and the change is merged. Now the pipeline makes the thing that you will deploy: one image, built once, stored in a registry.

## The job

Add this to the workflow from the last lesson. The full file is `labs/solutions/github-actions/orders-api.yml`.

```yaml
  image:
    needs: test
    if: github.ref == 'refs/heads/main'
    runs-on: ubuntu-latest
    timeout-minutes: 20
    permissions:
      contents: read
      packages: write
    outputs:
      digest: ${{ steps.push.outputs.digest }}
    steps:
      - uses: actions/checkout@v7
      - uses: docker/setup-buildx-action@v4
      - uses: docker/login-action@v4
        with:
          registry: ghcr.io
          username: ${{ github.actor }}
          password: ${{ secrets.GITHUB_TOKEN }}
      - id: meta
        uses: docker/metadata-action@v6
        with:
          images: ghcr.io/${{ github.repository }}
          tags: |
            type=sha,format=short,prefix=
            type=raw,value=main
      - id: push
        uses: docker/build-push-action@v7
        with:
          context: .
          push: true
          tags: ${{ steps.meta.outputs.tags }}
          labels: ${{ steps.meta.outputs.labels }}
          cache-from: type=gha
          cache-to: type=gha,mode=max
```

- `needs: test`: no image without green tests.
- `permissions`: only this job may write packages. `GITHUB_TOKEN` exists for the time of the run only, so there is no password to store.
- `metadata-action` creates the tags: one with the short commit hash, which never moves, and `main`, which always points to the newest. It also adds labels with the link to the source code.
- `cache-from` and `cache-to` store Docker layers between runs. Without them, a new machine builds everything from zero each time.

## Tags and versions

| Tag | Moves? | Use it for |
| --- | --- | --- |
| `3f9c2ab` | No | Deploys |
| `1.4.2` | Should not | Libraries and products with releases |
| `main` | Yes | Trying the newest build |
| `latest` | Yes | Avoid it for your own services |

A service that you deploy all the time does not need version numbers. The commit is the version.

## Architecture

If your laptop is a Mac with an Apple chip, it builds `linux/arm64` images. A normal server is `linux/amd64`, and there you see `exec format error`. In a pipeline you build for the server. If you need both:

```yaml
          platforms: linux/amd64,linux/arm64
```

Building for a foreign architecture is emulated and slow. For Java there is a trick: write `FROM --platform=$BUILDPLATFORM` for the build stage, because the jar is the same for all.

## Keep the registry clean

Every merge adds an image. Set a rule that deletes old ones, but keep at least the last 20 or 30 tagged versions. You need them to go back.

> **Watch out.** The first image you push to GitHub's registry is private, and a server needs a token to pull it. If the pull fails with `denied` or `unauthorized`, this is the reason in most cases, not the name.

## Try it

1. Add the job to your repository from the last lesson and merge something. Find the image under *Packages*.
2. Pull it on your machine and start it with `docker run`. Call `/api/version`.
3. Find the label with the source commit: `docker inspect IMAGE --format '{{json .Config.Labels}}'`
