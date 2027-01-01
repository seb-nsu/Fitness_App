import { z } from "zod";
import de from "zod/v4/locales/de.js";

// Every schema here imports Zod from this file, so the settings hold no matter which module loads first.
// No code generation: the CSP of player and studio forbids eval, and Zod would otherwise probe with new Function().
// Messages in German: the studio and the player show them.
z.config({ jitless: true, ...de() });

export { z };
