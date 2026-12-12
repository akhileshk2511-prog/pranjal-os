// Message keys for the admin nav, by href (items) and group id (groups). Labels in nav-config.ts stay the English
// source; the shell swaps in the user's language on the server, so no translation code ships to the browser.
export const NAV_ITEM_KEYS: Record<string, string> = {
  '/app': 'myDay', '/app/ask': 'ask', '/app/inbox': 'inbox', '/app/tasks': 'tasks', '/app/calendar': 'calendar',
  '/app/leads': 'leads', '/app/pipeline': 'pipeline', '/app/calling': 'calling', '/app/call-queues': 'callQueues',
  '/app/visits': 'visits', '/app/walk-ins': 'walkIns', '/app/deals': 'deals', '/app/contacts': 'contacts',
  '/app/listings': 'listings', '/app/buildings': 'buildings', '/app/owners': 'owners', '/app/projects': 'projects',
  '/app/matches': 'matches', '/app/leases': 'leases', '/app/deposits': 'deposits', '/app/keys': 'keys',
  '/app/inspections': 'inspections', '/app/maintenance': 'maintenance', '/app/bookings': 'bookings',
  '/app/payments': 'payments', '/app/commissions': 'commissions', '/app/invoices': 'invoices', '/app/expenses': 'expenses',
  '/app/campaigns': 'campaigns', '/app/automations': 'automations', '/app/broadcasts': 'broadcasts',
  '/app/email-campaigns': 'emailCampaigns', '/app/segments': 'segments', '/app/templates': 'templates',
  '/app/marketing/roi': 'ads', '/app/reviews': 'reviews', '/app/cms/pages': 'cmsPages', '/app/cms/posts': 'cmsPosts',
  '/app/cms/areas': 'cmsAreas', '/app/cms/media': 'cmsMedia', '/app/cms/forms': 'cmsForms', '/app/cms/menus': 'cmsMenus',
  '/app/cms/redirects': 'cmsRedirects', '/app/cms/settings': 'cmsSettings', '/app/partners/co-brokers': 'coBrokers',
  '/app/partners/channel': 'channelPartners', '/app/dashboard': 'dashboards', '/app/reports': 'reports',
  '/app/insights': 'insights', '/app/settings': 'settings', '/app/settings/integrations': 'integrations',
  '/app/dev/playground': 'playground', '/app/help': 'help',
};
