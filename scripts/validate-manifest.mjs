// Offline manifest validation against the schema bundled with
// @forge/manifest (the same package the Forge CLI uses). This covers
// most of what `forge lint` checks locally; `forge lint` itself needs
// `forge login`, which waits on the user's Atlassian account.
import { validate } from '@forge/manifest';

// No second argument: the processor loads manifest.yml from the
// current directory itself (run this from the app root).
const result = await validate(false);

if (result.success) {
  console.log('manifest.yml is valid against the bundled Forge schema');
  process.exit(0);
} else {
  console.error('manifest.yml failed validation:');
  console.error(JSON.stringify(result.errors, null, 2));
  process.exit(1);
}
