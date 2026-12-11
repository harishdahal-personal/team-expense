import { createMemoryRepo } from '../src/repo/memoryRepo.js';
import { runRepoContract } from './repoContract.js';
import { runApiSuite } from './apiSuite.js';
runRepoContract('memory store', async () => createMemoryRepo());
runApiSuite('API on memory store', async () => createMemoryRepo());
