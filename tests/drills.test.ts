import { describe, expect, it } from 'vitest'
import { drills } from '../src/sim/drills'
import { Shell } from '../src/sim/shell'

const open = (id: string) => {
  const drill = drills.find((d) => d.id === id)!
  const shell = new Shell(drill.setup())
  const run = (cmd: string) => shell.run(cmd).chunks.map((c) => c.text).join('')
  const done = () => drill.goals.map((g) => g.done(shell.w))
  return { drill, shell, run, done }
}

describe.each(drills.map((d) => [d.id, d] as const))('%s', (id, drill) => {
  it('is not solved at the start', () => {
    expect(open(id).done()).not.toContain(true)
  })

  it('is solved by its own solution', () => {
    const { shell, done } = open(id)
    for (const { cmd } of drill.solution) {
      const r = shell.run(cmd)
      const text = r.chunks.map((c) => c.text).join('')
      expect(text, `${cmd}\n${text}`).not.toMatch(/command not found|simulator (knows|does not|cannot|has no)|In the simulator/)
    }
    expect(done()).toEqual(drill.goals.map(() => true))
  })
})

describe('shortcuts that would be wrong on a real server', () => {
  it('chmod 777 starts the service but does not solve the drill', () => {
    const { run, done } = open('permission-denied')
    run('sudo chmod 777 /etc/orders-api/application.yaml && sudo systemctl start orders-api')
    expect(done()).toEqual([true, false, true])
  })

  it('making the service the owner lets it change its own configuration', () => {
    const { run, done } = open('permission-denied')
    run('sudo chown orders:orders /etc/orders-api/application.yaml; sudo systemctl start orders-api')
    expect(done()).toEqual([true, true, false])
  })

  it('needs sudo to stop the process of another user', () => {
    const { run, done } = open('port-conflict')
    expect(run('kill 2417')).toContain('Operation not permitted')
    expect(done()[0]).toBe(false)
  })

  it('deleting an open log file does not free the disk until the service restarts', () => {
    const { run, done } = open('disk-full')
    run('sudo rm /var/log/orders-api/debug.log')
    expect(run('df -h')).toContain('100%')
    expect(run('sudo lsof +L1')).toContain('(deleted)')
    expect(done()[0]).toBe(false)
    run('sudo systemctl stop orders-api; sudo systemctl start orders-api')
    expect(done()).toEqual([true, true, true])
  })

  it('deleting database files does not count as a solution', () => {
    const { run, done } = open('disk-full')
    run('sudo rm -rf /var/lib/postgresql/18/main/base')
    expect(done()).toEqual([false, false, false])
  })

  it('a nginx change without a reload has no effect, and a broken file is refused', () => {
    const { run, done } = open('bad-gateway')
    run("sudo sed -i 's/8081/8080/' /etc/nginx/conf.d/orders.conf")
    expect(run('curl -i localhost/api/version')).toContain('502')
    run("sudo sed -i 's/keepalive 16;/keepalive 16/' /etc/nginx/conf.d/orders.conf")
    expect(run('sudo nginx -t && sudo systemctl reload nginx')).toContain('is not terminated by ";"')
    expect(done()).toEqual([false, false])
  })

  it('docker compose restart keeps the old environment', () => {
    const { run, done } = open('container-crash')
    run("cd orders && sed -i 's/localhost/db/' .env && docker compose restart")
    expect(done()).toEqual([false, false])
    run('docker compose up -d')
    expect(done()).toEqual([true, true])
  })

  it('a rollback makes the pods ready but does not release the new version', () => {
    const { run, done } = open('bad-rollout')
    run('kubectl rollout undo deployment/orders-api')
    expect(run('kubectl rollout status deployment/orders-api')).toContain('successfully rolled out')
    expect(done()).toEqual([true, true, false])
  })

  it('a limit that is still too small stays in CrashLoopBackOff', () => {
    const { run, done } = open('oom-killed')
    run('kubectl set resources deployment/report-worker --limits=memory=512Mi')
    expect(run('kubectl get pods')).toContain('CrashLoopBackOff')
    expect(done()[1]).toBe(false)
    run('kubectl set resources deployment/report-worker --limits=memory=8Gi')
    expect(done().slice(1)).toEqual([true, false])
  })

  it('deleting a pod does not help, the Deployment makes a new one', () => {
    const { run } = open('oom-killed')
    const pod = /report-worker-\S+/.exec(run('kubectl get pods'))![0]
    run(`kubectl delete pod ${pod}`)
    const after = run('kubectl get pods')
    expect(after).not.toContain(pod)
    expect(after).toContain('report-worker-')
  })

  it('a selector that is changed only in the cluster leaves the file wrong', () => {
    const { run, done } = open('no-endpoints')
    run('kubectl set selector service orders-api app=orders-api')
    expect(done()).toEqual([true, true, false])
  })
})
