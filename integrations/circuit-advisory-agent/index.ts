/** Preparation only until the actual version-matched Circuit SDK check, owner
 * upload, Paper admission and endpoint acceptance gates have been executed. */
import {agent} from 'circuit:sdk';
import {runCircuitAdvisoryOnce} from './client.ts';

export default agent({
  state:{attempted:false},
  async run(ctx) {
    await runCircuitAdvisoryOnce({
      processId:ctx.processId,eventId:ctx.eventId,state:ctx.state,
      log:async message=>{await ctx.log(message);},
      stop:async()=>{await ctx.stop();},
    },process.env);
  },
});
