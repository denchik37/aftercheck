// Explicit local installation, never a tool exposed to an agent caller.
import {mkdir, copyFile, lstat} from 'node:fs/promises';
import {resolve, join, dirname} from 'node:path';
import {fileURLToPath} from 'node:url';
const source = fileURLToPath(new URL('../../.agents/skills/control-tower/', import.meta.url));
const files = ['SKILL.md', 'agents/openai.yaml', 'references/tool-contract.md', 'references/financial-semantics.md', 'references/example-workflows.md'];
export async function installControlTowerSkill(targetDirectory) {
  const target = resolve(targetDirectory), destination = join(target, 'control-tower');
  const info = await lstat(target);
  if (!info.isDirectory() || info.isSymbolicLink()) throw new Error('AGENT_SKILL_INSTALL_TARGET');
  // Never overwrite an installed skill or follow a destination link.
  await mkdir(destination, {mode: 0o755});
  for (const folder of ['agents', 'references']) await mkdir(join(destination, folder));
  for (const file of files) await copyFile(join(source, file), join(destination, file), 1);
  return {schemaVersion: 'aftercheck.agent-skill-installation.v1', skill: 'control-tower', files,
    runtimeDiscoveryConvention: '.agents/skills/control-tower', executableRuntimeQualified: false};
}
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    const [flag, target, ...extra] = process.argv.slice(2);
    if (flag !== '--target' || !target || extra.length) throw new Error('AGENT_SKILL_INSTALL_USAGE');
    process.stdout.write(JSON.stringify(await installControlTowerSkill(target)) + '\n');
  } catch {process.stderr.write('AGENT_SKILL_INSTALL_REJECTED\n'); process.exitCode = 1;}
}
