import { beforeEach, describe, expect, it } from 'vitest'
import { drills } from '../src/sim/drills'
import { human } from '../src/sim/fs'
import { Shell } from '../src/sim/shell'

let shell: Shell
const run = (cmd: string) => shell.run(cmd).chunks.map((c) => c.text).join('')

beforeEach(() => {
  shell = new Shell(drills.find((d) => d.id === 'first-login')!.setup())
  run('cd /tmp')
  run("printf 'pear 3\\napple 10\\npear 3\\nfig 7\\n' > fruit.txt")
})

describe('shell', () => {
  it.each([
    ['echo one   two', 'one two\n'],
    ['echo "one   two"', 'one   two\n'],
    ["echo '$HOME' $HOME \"$HOME\"", '$HOME /home/deploy /home/deploy\n'],
    ['echo a; echo b', 'a\nb\n'],
    ['true && echo yes || echo no', 'yes\n'],
    ['false && echo yes || echo no', 'no\n'],
    ['false; echo $?', '1\n'],
    ['X=5; echo ${X}0 ${Y:-none}', '50 none\n'],
    ['echo $(echo inner | tr a-z A-Z)', 'INNER\n'],
    ['echo "count: $(wc -l < fruit.txt)"', 'count: 4\n'],
    ['echo *.txt', 'fruit.txt\n'],
    ['echo "*.txt"', '*.txt\n'],
    ['echo x > a.log; echo y >> a.log; cat a.log', 'x\ny\n'],
    ['ls nothing 2>/dev/null; echo $?', '2\n'],
    ['ls nothing > all.txt 2>&1; cat all.txt', "ls: cannot access 'nothing': No such file or directory\n"],
    ['echo a\\ b', 'a b\n'],
    ['echo done # comment', 'done\n'],
  ])('%s', (cmd, expected) => {
    expect(run(cmd)).toBe(expected)
  })

  it.each([
    ['nosuch', 'bash: nosuch: command not found\n'],
    ['echo "open', 'unexpected EOF'],
    ['| wc', 'syntax error'],
    ['cat /etc/orders-api', 'Is a directory'],
    ['cat /root/x', 'Permission denied'],
    ['echo x > /etc/hosts', 'Permission denied'],
    ['for i in 1 2; do echo $i; done', 'does not run "for" blocks'],
  ])('reports an error for: %s', (cmd, expected) => {
    expect(run(cmd)).toContain(expected)
  })

  it('does not let sudo open the file of a redirect', () => {
    expect(run('sudo echo x > /etc/hosts')).toContain('Permission denied')
    run('echo 10.0.0.1 db | sudo tee -a /etc/hosts')
    expect(run('cat /etc/hosts')).toContain('10.0.0.1 db')
  })

  it('completes commands and paths', () => {
    expect(shell.complete('cat /etc/orders').line).toBe('cat /etc/orders-api/')
    expect(shell.complete('systemc').line).toBe('systemctl ')
    expect(shell.complete('cat fr').line).toBe('cat fruit.txt ')
  })

  it('shows the current directory in the prompt', () => {
    run('cd')
    expect(shell.prompt).toBe('deploy@web-01:~$')
    run('cd /srv/logs')
    expect(shell.prompt).toBe('deploy@web-01:/srv/logs$')
  })
})

describe('text tools', () => {
  it.each([
    ['sort fruit.txt | uniq -c | sort -rn | head -1', '      2 pear 3\n'],
    ['sort -k2 -n fruit.txt | tail -1', 'apple 10\n'],
    ['sort -u fruit.txt | wc -l', '3\n'],
    ["awk '{print $1}' fruit.txt | sort -u", 'apple\nfig\npear\n'],
    ["awk '$2 > 5 {print $2, $1}' fruit.txt", '10 apple\n7 fig\n'],
    ["awk '/pear/ {print NR}' fruit.txt", '1\n3\n'],
    ["awk -F: '{print $1}' /etc/hosts", '127.0.0.1 localhost\n'],
    ['grep -c pear fruit.txt', '2\n'],
    ['grep -vn pear fruit.txt', '2:apple 10\n4:fig 7\n'],
    ["grep -E 'fig|apple' fruit.txt", 'apple 10\nfig 7\n'],
    ['grep -A1 apple fruit.txt', 'apple 10\npear 3\n'],
    ["grep -o '[0-9]*' fruit.txt | sort -n | tail -1", '10\n'],
    ["cut -d' ' -f2 fruit.txt | head -2", '3\n10\n'],
    ["sed 's/pear/plum/' fruit.txt | head -1", 'plum 3\n'],
    ["sed -n '2,3p' fruit.txt", 'apple 10\npear 3\n'],
    ["sed -E 's/([a-z]+) ([0-9]+)/\\2 \\1/' fruit.txt | tail -1", '7 fig\n'],
    ["sed '/pear/d' fruit.txt", 'apple 10\nfig 7\n'],
    ['tail -n +3 fruit.txt', 'pear 3\nfig 7\n'],
    ["find /srv -name '*.html'", '/srv/templates/invoice-2026.html\n'],
    ['ls /srv | cat', 'logs\ntemplates\n'],
  ])('%s', (cmd, expected) => {
    expect(run(cmd)).toBe(expected)
  })
})

describe('sizes', () => {
  it('rounds up like df -h', () => {
    expect(human(512)).toBe('512')
    expect(human(1536)).toBe('1.5K')
    expect(human(24.6 * 1024 ** 3)).toBe('25G')
  })
})
