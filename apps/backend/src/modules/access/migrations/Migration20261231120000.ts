import { Migration } from "@medusajs/framework/mikro-orm/migrations";
import { ROLE_PERMISSIONS, STAFF_ROLES } from "@klarone/shared";

/**
 * Phase 7: access module (`DATABASE_SCHEMA.md` §5.4) + permission matrix seed
 * from `AUTHORIZATION_SPEC.md` §5.
 */
export class Migration20261231120000 extends Migration {
  override async up(): Promise<void> {
    this.addSql(`
      create table if not exists "staff_profile" (
        "user_id" text not null,
        "role" text not null,
        "display_name" text null,
        "is_active" boolean not null default true,
        "invited_by" text null,
        "created_at" timestamptz not null default now(),
        "updated_at" timestamptz not null default now(),
        "deactivated_at" timestamptz null,
        constraint "staff_profile_pkey" primary key ("user_id")
      );
    `);
    this.addSql(`create index if not exists "IDX_staff_profile_role" on "staff_profile" ("role");`);

    this.addSql(`
      create table if not exists "role_permission" (
        "role" text not null,
        "permission_key" text not null,
        constraint "role_permission_pkey" primary key ("role", "permission_key")
      );
    `);

    this.addSql(`
      create table if not exists "staff_invite" (
        "id" text not null,
        "email" text not null,
        "role" text not null,
        "token_hash" text not null,
        "invited_by" text null,
        "expires_at" timestamptz not null,
        "accepted_at" timestamptz null,
        "revoked_at" timestamptz null,
        "created_at" timestamptz not null default now(),
        "updated_at" timestamptz not null default now(),
        constraint "staff_invite_pkey" primary key ("id")
      );
    `);
    this.addSql(`create index if not exists "IDX_staff_invite_email" on "staff_invite" ("email");`);
    this.addSql(`create index if not exists "IDX_staff_invite_token_hash" on "staff_invite" ("token_hash");`);

    this.addSql(`
      create table if not exists "audit_log" (
        "id" text not null,
        "actor_user_id" text null,
        "actor_role" text null,
        "action" text not null,
        "resource_type" text not null,
        "resource_id" text not null,
        "before_state" jsonb null,
        "after_state" jsonb null,
        "ip_hash" text null,
        "request_id" text null,
        "created_at" timestamptz not null default now(),
        constraint "audit_log_pkey" primary key ("id")
      );
    `);
    this.addSql(`create index if not exists "IDX_audit_log_created_at" on "audit_log" ("created_at" desc);`);
    this.addSql(`create index if not exists "IDX_audit_log_actor" on "audit_log" ("actor_user_id");`);
    this.addSql(`create index if not exists "IDX_audit_log_resource" on "audit_log" ("resource_type", "resource_id");`);
    this.addSql(`create index if not exists "IDX_audit_log_action" on "audit_log" ("action");`);

    for (const role of STAFF_ROLES) {
      for (const permission of ROLE_PERMISSIONS[role]) {
        this.addSql(
          `insert into "role_permission" ("role", "permission_key") values ('${role}', '${permission}') on conflict do nothing;`
        );
      }
    }
  }

  override async down(): Promise<void> {
    this.addSql(`drop table if exists "audit_log" cascade;`);
    this.addSql(`drop table if exists "staff_invite" cascade;`);
    this.addSql(`drop table if exists "role_permission" cascade;`);
    this.addSql(`drop table if exists "staff_profile" cascade;`);
  }
}
