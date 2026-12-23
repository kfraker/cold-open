CREATE TABLE "script_changes" (
	"project_id" uuid NOT NULL,
	"from_version" integer NOT NULL,
	"to_version" integer NOT NULL,
	"steps" jsonb NOT NULL,
	"client_id" text NOT NULL,
	"user_id" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "script_changes_pk" PRIMARY KEY("project_id","from_version"),
	CONSTRAINT "script_changes_versions_check" CHECK ("script_changes"."from_version" < "script_changes"."to_version")
);
--> statement-breakpoint
CREATE TABLE "scripts" (
	"project_id" uuid PRIMARY KEY NOT NULL,
	"doc" jsonb NOT NULL,
	"authors" jsonb NOT NULL,
	"saved_version" integer NOT NULL,
	"version" integer NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "scripts_versions_check" CHECK (0 <= "scripts"."saved_version" and "scripts"."saved_version" <= "scripts"."version")
);
--> statement-breakpoint
ALTER TABLE "script_changes" ADD CONSTRAINT "script_changes_project_id_scripts_project_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."scripts"("project_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "scripts" ADD CONSTRAINT "scripts_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE cascade ON UPDATE no action;