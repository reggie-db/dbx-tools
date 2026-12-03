/** Typed source patches applied to the synchronized Graphiti MCP server. */

import { indentBlock } from "@dbx-tools/projen";

/** One exact source replacement applied after synchronizing Graphiti. */
export interface GraphitiPatch {
  /** Exact upstream source fragment. */
  readonly find: string;
  /** Repository replacement fragment. */
  readonly replace: string;
}

/** Patches required for durable queue draining and actionable error propagation. */
export const GRAPHITI_PATCHES = [
  {
    find: indentBlock(
      8,
      /*python*/ `
              self._queue_workers: dict[str, bool] = {}
              # Store the graphiti client after initialization
            `,
    ),
    replace: indentBlock(
      8,
      /*python*/ `
              self._queue_workers: dict[str, bool] = {}
              self._worker_tasks: dict[str, asyncio.Task[None]] = {}
              self._queue_errors: dict[str, list[Exception]] = {}
              # Store the graphiti client after initialization
            `,
    ),
  },
  {
    find: "            asyncio.create_task(self._process_episode_queue(group_id))",
    replace:
      "            self._worker_tasks[group_id] = asyncio.create_task(self._process_episode_queue(group_id))",
  },
  {
    find: indentBlock(
      20,
      /*python*/ `
              logger.error(
                  f'Error processing queued episode for group_id {group_id}: {str(e)}'
              )
            `,
    ),
    replace: indentBlock(
      20,
      /*python*/ `
              logger.exception(
                  'Error processing queued episode for group_id %s', group_id
              )
              self._queue_errors.setdefault(group_id, []).append(e)
            `,
    ),
  },
  {
    find: "            logger.error(f'Unexpected error in queue worker for group_id {group_id}: {str(e)}')",
    replace: indentBlock(
      12,
      /*python*/ `
                logger.exception(
                    'Unexpected error in queue worker for group_id %s', group_id
                )
              `,
    ),
  },
  {
    find: indentBlock(
      12,
      /*python*/ `
              except Exception as e:
                  logger.error(f'Failed to process episode {uuid} for group {group_id}: {str(e)}')
            `,
    ),
    replace: indentBlock(
      12,
      /*python*/ `
              except Exception:
                  logger.exception(
                      'Failed to process episode %s for group %s', uuid, group_id
                  )
            `,
    ),
  },
  {
    find: indentBlock(
      4,
      /*python*/ `
              except Exception as e:
                  logger.error(f'Error initializing Graphiti MCP server: {str(e)}')
            `,
    ),
    replace: indentBlock(
      4,
      /*python*/ `
              except Exception:
                  logger.exception('Error initializing Graphiti MCP server')
            `,
    ),
  },
  {
    find: indentBlock(
      12,
      /*python*/ `
              self._queue_workers[group_id] = False
              logger.info(f'Stopped episode queue worker for group_id: {group_id}')
            `,
    ),
    replace: indentBlock(
      12,
      /*python*/ `
              self._queue_workers[group_id] = False
              self._worker_tasks.pop(group_id, None)
              logger.info(f'Stopped episode queue worker for group_id: {group_id}')
            `,
    ),
  },
  {
    find: `${indentBlock(
      4,
      /*python*/ `
              def get_queue_size(self, group_id: str) -> int:
            `,
    )}\n`,
    replace: `${indentBlock(
      4,
      /*python*/ `
              async def wait_until_idle(self, group_id: str | None = None) -> None:
                  """Wait until queued and in-flight episode work completes."""
                  group_ids = (
                      [group_id]
                      if group_id is not None and group_id in self._episode_queues
                      else list(self._episode_queues)
                      if group_id is None
                      else []
                  )
                  await asyncio.gather(*(self._episode_queues[key].join() for key in group_ids))
                  errors = [
                      error
                      for key in group_ids
                      for error in self._queue_errors.pop(key, [])
                  ]
                  if errors:
                      raise RuntimeError(f'Queued episode processing failed: {errors[0]}') from errors[0]

              async def close(self) -> None:
                  """Drain episode work and stop idle queue workers."""
                  error: Exception | None = None
                  try:
                      await self.wait_until_idle()
                  except Exception as caught:
                      error = caught
                  tasks = list(self._worker_tasks.values())
                  for task in tasks:
                      task.cancel()
                  if tasks:
                      await asyncio.gather(*tasks, return_exceptions=True)
                  self._worker_tasks.clear()
                  self._queue_workers.clear()
                  self._queue_errors.clear()
                  if error is not None:
                      raise error

              def get_queue_size(self, group_id: str) -> int:
            `,
    )}\n`,
  },
  {
    find: "uuid (str, optional): Optional UUID for the episode",
    replace:
      "uuid (str, optional): UUID of an existing episode to update; omit it to create a new episode",
  },
] satisfies readonly GraphitiPatch[];
