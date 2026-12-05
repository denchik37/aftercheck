import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp, mkdir, readFile, symlink, rm} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {installControlTowerSkill} from '../scripts/agent-skill/install.mjs';

test('AS-01/02 portable skill installs cleanly with matching metadata and refuses overwrites/links', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'aftercheck-skill-'));
  try {
    const target = join(directory, '.agents', 'skills'); await mkdir(target, {recursive: true});
    const installed = await installControlTowerSkill(target);
    for (const file of installed.files) assert.equal(await readFile(join(target, 'control-tower', file), 'utf8'),
      await readFile(new URL('../.agents/skills/control-tower/' + file, import.meta.url), 'utf8'));
    const skill = await readFile(join(target, 'control-tower/SKILL.md'), 'utf8');
    const metadata = skill.match(/^---\nname: ([^\n]+)\ndescription: ([^\n]+)\n---/);
    assert(metadata); assert.equal(metadata[1], 'control-tower');
    assert(/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(metadata[1])); assert(metadata[1].length <= 64);
    assert(metadata[2].length > 0 && metadata[2].length <= 1024);
    for (const [, ref] of skill.matchAll(/\]\((references\/[^)]+)\)/g)) assert(installed.files.includes(ref));
    await assert.rejects(installControlTowerSkill(target), /EEXIST/);
    await symlink(target, join(directory, 'linked'));
    await assert.rejects(installControlTowerSkill(join(directory, 'linked')), /AGENT_SKILL_INSTALL_TARGET/);
  } finally {await rm(directory, {recursive: true, force: true});}
});
