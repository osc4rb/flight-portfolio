/* Shared by every page in world/sites/. The world's frame (world/game/Portal.js) lifts its white cover as soon as a page
   of ours says it has loaded; the frame's own button is the way back to the island. */
if (window.parent !== window) addEventListener('load', () => { try { window.parent.postMessage({ type: 'portal-ready' }, '*') } catch (e) {} })
