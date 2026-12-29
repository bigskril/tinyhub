// The button labels used on each site. If a site renames a button, this is the only file to change.
// These have NOT been confirmed against your signed-in pages. A missing label stops the task safely.
import { MARKETS } from './markets.js';

export const DELIST = {
  poshmark: [{ click: 'delete( this)? listing|delete' }, { click: 'yes|delete|confirm|yes, delete.*' }],
  mercari: [{ click: 'delete( listing)?|deactivate' }, { click: 'yes|delete|confirm|yes, delete.*|deactivate' }],
  depop: [{ click: 'delete( listing| item)?' }, { click: 'yes|delete|confirm|yes, delete.*' }],
};

// The last buttons when listing. Flow State presses one only when it is the only match on the page.
export const LIST = {
  poshmark: { next: 'next', post: 'list( this)?( item)?|publish' },
  mercari: { post: 'list( item)?' },
  depop: { next: 'next|continue', post: 'post( now| item| listing)?|publish|list item' },
  vinted: { post: 'upload|publish|add' },
  facebook: { next: 'next', post: 'publish' },
};

export const OFFER = {
  poshmark: (price) => [
    { click: 'offer/price drop|offer to likers|price drop' }, { click: 'offer to likers', optional: true },
    { type: 'offer|price', value: price }, { click: 'apply|continue|next', optional: true }, { click: 'submit|send offer|submit offer' },
  ],
  mercari: (price) => [
    { click: 'offer to likers|send offer.*|promote' }, { click: 'offer to likers', optional: true },
    { type: 'offer|price', value: price }, { click: 'send( offer)?|submit|confirm' },
  ],
  depop: (price) => [
    { click: 'send offers?.*|offer to likers' }, { type: 'offer|price', value: price }, { click: 'send( offers?)?|confirm' },
  ],
};

export const SHARE = { each: 'share', then: '(share )?to my followers|my followers', pauseMs: 5000 };
export const FOLLOW = { each: 'follow', pauseMs: 6000 };

export const editPage = (mp, id) => MARKETS[mp].editUrl?.(id) || MARKETS[mp].toUrl(id);
