import { messageTitle as title } from "./model.mjs";
import { cardSource } from "./module-threads.mjs";

// Keep the card permalink out of previews, search results and reply quotes.
export const messageTitle = message => cardSource(message)?.text ?? title(message);
