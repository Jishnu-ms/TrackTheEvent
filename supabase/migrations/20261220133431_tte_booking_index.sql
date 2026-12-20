-- Match the composite event/order constraint and support event-scoped lookups.
create index tickets_event_booking on tte.tickets(event,booking);
