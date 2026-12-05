import { makeSqliteRepo } from './support.js';
import { runRepoContract } from './repoContract.js';
import { runApiSuite } from './apiSuite.js';
runRepoContract('SQL store on SQLite', makeSqliteRepo);
runApiSuite('API on SQL store (SQLite)', makeSqliteRepo);
