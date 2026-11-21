// `prisma db seed` entry point (BE-2.2). The seed itself is in src/seed.ts, so that it is
// typechecked, linted and testable like the rest of the application code.
import { runSeed } from '../src/seed';

await runSeed();
