import type { PlaceId } from "../../places/catalog.ts";
import greenhouse from "./greenhouse.jpg?url";
import kitchen from "./kitchen.jpg?url";
import lab from "./lab.jpg?url";
import picnic from "./picnic.jpg?url";
import restaurant from "./restaurant.jpg?url";
import windowsill from "./windowsill.jpg?url";

// Offline renders of the game's sets keep the television from building a second world to open Places.
const POSTCARDS: Readonly<Record<PlaceId, string>> = { greenhouse, kitchen, lab, picnic, restaurant, windowsill };

const images = new Map<PlaceId, Promise<HTMLImageElement>>();

export function loadPostcard(id: PlaceId) {
  let pending = images.get(id);
  if (!pending) {
    pending = new Promise<HTMLImageElement>((resolve, reject) => {
      const image = new Image();
      image.onload = () => resolve(image);
      image.onerror = () => {
        images.delete(id);
        reject();
      };
      image.src = POSTCARDS[id];
    });
    images.set(id, pending);
  }
  return pending;
}
