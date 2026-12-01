
CREATE TABLE "organizations" (
    "id" serial PRIMARY KEY NOT NULL,
    "name" varchar(120) NOT NULL,
    "slug" varchar(80) NOT NULL,
    "created_at" timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT "organizations_slug_unique" UNIQUE("slug")
);
--> statement-breakpoint
ALTER TABLE "categories" DROP CONSTRAINT "categories_name_unique";
--> statement-breakpoint
ALTER TABLE "ingredients" DROP CONSTRAINT "ingredients_name_unique";
--> statement-breakpoint
ALTER TABLE "ingredients" DROP CONSTRAINT "ingredients_category_id_categories_id_fk";
--> statement-breakpoint
ALTER TABLE "inventory_movements" DROP CONSTRAINT "inventory_movements_ingredient_id_ingredients_id_fk";
--> statement-breakpoint
ALTER TABLE "categories" ADD COLUMN "organization_id" integer NOT NULL;
--> statement-breakpoint
ALTER TABLE "ingredients" ADD COLUMN "organization_id" integer NOT NULL;
--> statement-breakpoint
ALTER TABLE "inventory_movements" ADD COLUMN "organization_id" integer NOT NULL;
--> statement-breakpoint
ALTER TABLE "categories" ADD CONSTRAINT "categories_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE restrict ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "ingredients" ADD CONSTRAINT "ingredients_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE restrict ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "inventory_movements" ADD CONSTRAINT "inventory_movements_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE restrict ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "categories" ADD CONSTRAINT "categories_org_name_unique" UNIQUE("organization_id", "name");
--> statement-breakpoint
ALTER TABLE "categories" ADD CONSTRAINT "categories_id_org_unique" UNIQUE("id", "organization_id");
--> statement-breakpoint
ALTER TABLE "ingredients" ADD CONSTRAINT "ingredients_org_name_unique" UNIQUE("organization_id", "name");
--> statement-breakpoint
ALTER TABLE "ingredients" ADD CONSTRAINT "ingredients_id_org_unique" UNIQUE("id", "organization_id");
--> statement-breakpoint
ALTER TABLE "ingredients" ADD CONSTRAINT "ingredients_category_org_fk" FOREIGN KEY ("category_id", "organization_id") REFERENCES "public"."categories"("id", "organization_id") ON DELETE restrict ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "inventory_movements" ADD CONSTRAINT "inventory_movements_ingredient_org_fk" FOREIGN KEY ("ingredient_id", "organization_id") REFERENCES "public"."ingredients"("id", "organization_id") ON DELETE restrict ON UPDATE no action;
--> statement-breakpoint
CREATE INDEX "categories_organization_idx" ON "categories" USING btree ("organization_id");
--> statement-breakpoint
CREATE INDEX "ingredients_organization_idx" ON "ingredients" USING btree ("organization_id");
--> statement-breakpoint
CREATE INDEX "inventory_movements_organization_idx" ON "inventory_movements" USING btree ("organization_id");
