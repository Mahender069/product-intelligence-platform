const modules = ['tasks', 'collaboration', 'payments', 'notifications', 'reporting', 'integrations'];
const segments = ['enterprise', 'mid_market', 'smb', 'free'];

export function generateDataset(seed = 'projectflow-demo', counts = {}) {
  const customerCount = counts.customers ?? 200;
  const ticketCount = counts.tickets ?? 1500;
  const feedbackCount = counts.feedback ?? 500;
  const customers = Array.from({ length: customerCount }, (_, index) => ({ external_id: `CUS-${String(index + 1).padStart(4, '0')}`, name: `ProjectFlow customer ${index + 1}`, segment: segments[index % segments.length] }));
  const tickets = Array.from({ length: ticketCount }, (_, index) => {
    const module = modules[index % modules.length];
    const plantedError = index % 137 === 0;
    return { ticket_id: `TKT-${String(index + 1).padStart(5, '0')}`, subject: plantedError ? 'Notification delivery failure' : `${module} workflow feedback`, message: plantedError ? 'ERR_NOTIFICATION_402 prevents notification delivery after the September release.' : `${module} needs a clearer and more reliable workflow for customer ${index % customerCount + 1}.`, created_at: new Date(Date.UTC(2026, index % 3 + 8, index % 27 + 1)).toISOString(), customer_id: customers[index % customerCount].external_id, product_module: module, priority: ['low', 'medium', 'high', 'urgent'][index % 4] };
  });
  const feedback = Array.from({ length: feedbackCount }, (_, index) => ({ feedback_id: `FB-${String(index + 1).padStart(5, '0')}`, kind: ['feature_request', 'review', 'interview'][index % 3], title: `${modules[index % modules.length]} customer feedback`, text: index % 11 === 0 ? 'Enterprise customers report too many alerts and request custom notification rules.' : `Customer ${index % customerCount + 1} shared feedback about ${modules[index % modules.length]}.`, created_at: new Date(Date.UTC(2026, index % 3 + 8, index % 27 + 1)).toISOString(), customer_id: customers[index % customerCount].external_id, rating: index % 5 + 1, product_module: modules[index % modules.length] }));
  const documents = [
    { sourceType: 'product_doc', externalId: 'DOC-NOTIFICATIONS', title: 'Notifications guide', body: '# Delivery\nNotifications retry when delivery fails.\n\n# Rules\nCustom notification rules are supported.', occurredAt: '2026-09-20T00:00:00.000Z', productModule: 'notifications', restricted: false },
    { sourceType: 'release_note', externalId: 'REL-2026-09', title: '2026.09', body: 'September release improves collaboration and notifications.', occurredAt: '2026-09-01T00:00:00.000Z', productModule: 'notifications', restricted: false },
    { sourceType: 'decision_record', externalId: 'DEC-BULK-EXPORT', featureKey: 'bulk_export', title: 'Bulk export capacity', status: 'postponed', reason: 'Queue capacity is constrained.', constraints: ['queue capacity'], body: 'Bulk export is postponed because queue capacity is constrained.', occurredAt: '2026-09-25T00:00:00.000Z', productModule: 'reporting', restricted: false },
  ];
  for (const ticket of tickets) documents.push({ sourceType: 'support_ticket', externalId: ticket.ticket_id, title: ticket.subject, body: ticket.message, occurredAt: ticket.created_at, productModule: ticket.product_module, restricted: false });
  for (const item of feedback) documents.push({ sourceType: 'feedback', externalId: item.feedback_id, title: item.title, body: item.text, occurredAt: item.created_at, productModule: item.product_module, restricted: false });
  return { seed, customers, tickets, feedback, documents };
}
