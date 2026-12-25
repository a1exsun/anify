// Hosts a checked-out Engine's own isolated fixture. Tokens travel only over the parent's IPC channel.
import { pathToFileURL } from 'node:url';

const helper = (name) => import(pathToFileURL(`${process.cwd()}/tests/helpers/${name}.ts`).href);
const { startLocalEngine } = await helper('local-engine');
const { companionWorld, publishedWorld } = await helper('companion-worlds');
const { completeMedia } = await helper('engine-client');

const engine = await startLocalEngine({ port: 0 });
const original = { A: await engine.seedReality('A'), B: await engine.seedReality('B') };

// The fixture calls a render finished as soon as it is in this list, so keeping it out leaves the real task running.
const append = Array.prototype.push;
const held = [];
let holding = false;
engine.renders.push = (render) => append.call(holding ? held : engine.renders, render);

/** Finish the running adventure through the GM tools, as an ordinary ending does. */
async function endAdventure(account) {
  const { adventure, resumeCheckpoint } = (await engine.save(account)).game;
  const run = { thread: adventure.gmThreadId };
  const { operation_id } = await engine.tool(account, 'roll_check', { adventure_session_id: adventure.sessionId,
    revision: resumeCheckpoint.revision, action: 'Go home', ability: 'INT', dc: 10, stakes: 'None.' }, run);
  await engine.tool(account, 'anify_apply_gm_resolution', { operation_id,
    resolution: { type: 'adventure', narrative: 'Home.', choices: [], adventureEnd: { reason: 'completed' } } }, run);
}

async function republish({ worldId, change }) {
  const world = companionWorld(worldId);
  if (change === 'close') world.world.available = false;
  if (change === 'move') {
    for (const area of world.areas) if (area.id === 'town') area.id = 'harbor';
    for (const area of world.areas) area.connectedAreas = area.connectedAreas.map((area) => area === 'town' ? 'harbor' : area);
  }
  await engine.publish(...publishedWorld(world, 2));
}

process.on('message', async ({ command, ...input }) => {
  let result;
  try {
    if (command === 'republish') await republish(input);
    if (command === 'media') {
      // The signed link stays in this process.
      const { active, sourceSessionId, taskId, kind } = await completeMedia(engine, input.account, input.kind);
      result = { active, sourceSessionId, taskId, kind };
    }
    if (command === 'hold') {
      holding = input.hold;
      if (!holding) append.apply(engine.renders, held.splice(0));
    }
    if (command === 'end') await endAdventure(input.account);
    if (command === 'lose') await engine.loseAssets('ANIFY_MEDIA_ASSETS', [`private-adventure-media/${input.taskId}.${input.kind === 'image' ? 'png' : 'mp4'}`]);
    process.send({ refused: engine.refused, result });
  } catch (error) {
    process.send({ refused: engine.refused, error: String(error) });
  }
});
process.on('disconnect', () => void engine.dispose().finally(() => process.exit()));
process.send({ url: engine.url.origin, tokens: engine.tokens, original });
