-- What stands before the @ of the company's own address, when it has one.
alter table companies add column mail_box text unique check (mail_box ~ '^[a-z0-9-]{8,60}$');
