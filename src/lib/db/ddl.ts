/**
 * Idempotent schema. The app runs this once on startup so a fresh database
 * (local PGlite or a new Neon database) works without a migration step.
 */
export const DDL: string[] = [
  `CREATE TABLE IF NOT EXISTS users (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    email text NOT NULL UNIQUE,
    password_hash text NOT NULL,
    name text NOT NULL,
    city text NOT NULL DEFAULT 'Bengaluru',
    address_text text NOT NULL DEFAULT '',
    lat double precision NOT NULL DEFAULT 12.9716,
    lng double precision NOT NULL DEFAULT 77.5946,
    diet text NOT NULL DEFAULT 'veg',
    allergens jsonb NOT NULL DEFAULT '[]'::jsonb,
    default_budget integer NOT NULL DEFAULT 500,
    created_at timestamptz NOT NULL DEFAULT now()
  )`,
  `CREATE TABLE IF NOT EXISTS sessions (
    token_hash text PRIMARY KEY,
    user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    expires_at timestamptz NOT NULL,
    created_at timestamptz NOT NULL DEFAULT now()
  )`,
  `CREATE TABLE IF NOT EXISTS api_tokens (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    token_hash text NOT NULL,
    user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    label text NOT NULL DEFAULT 'mcp',
    created_at timestamptz NOT NULL DEFAULT now(),
    last_used_at timestamptz,
    expires_at timestamptz
  )`,
  `CREATE UNIQUE INDEX IF NOT EXISTS api_tokens_hash_idx ON api_tokens (token_hash)`,
  `CREATE INDEX IF NOT EXISTS api_tokens_user_idx ON api_tokens (user_id)`,
  `CREATE TABLE IF NOT EXISTS restaurants (
    id text PRIMARY KEY,
    name text NOT NULL,
    city text NOT NULL,
    cuisine text NOT NULL,
    description text NOT NULL DEFAULT '',
    lat double precision NOT NULL,
    lng double precision NOT NULL,
    rating double precision NOT NULL,
    open_hours text NOT NULL,
    is_open boolean NOT NULL DEFAULT true,
    price_band integer NOT NULL DEFAULT 2
  )`,
  `CREATE TABLE IF NOT EXISTS dishes (
    id text PRIMARY KEY,
    restaurant_id text NOT NULL REFERENCES restaurants(id) ON DELETE CASCADE,
    name text NOT NULL,
    veg_type text NOT NULL,
    jain_friendly boolean NOT NULL DEFAULT false,
    spice_level integer NOT NULL DEFAULT 1,
    allergens jsonb NOT NULL DEFAULT '[]'::jsonb,
    price integer NOT NULL,
    prep_minutes integer NOT NULL DEFAULT 15,
    rating double precision NOT NULL DEFAULT 4
  )`,
  `CREATE INDEX IF NOT EXISTS dishes_restaurant_idx ON dishes (restaurant_id)`,
  `CREATE TABLE IF NOT EXISTS carts (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    restaurant_id text,
    status text NOT NULL DEFAULT 'open',
    version integer NOT NULL DEFAULT 1,
    constraints jsonb NOT NULL DEFAULT '{}'::jsonb,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
  )`,
  `CREATE INDEX IF NOT EXISTS carts_user_idx ON carts (user_id, status)`,
  `CREATE TABLE IF NOT EXISTS cart_items (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    cart_id uuid NOT NULL REFERENCES carts(id) ON DELETE CASCADE,
    dish_id text NOT NULL REFERENCES dishes(id),
    qty integer NOT NULL DEFAULT 1,
    added_at timestamptz NOT NULL DEFAULT now()
  )`,
  `CREATE UNIQUE INDEX IF NOT EXISTS cart_items_cart_dish_idx ON cart_items (cart_id, dish_id)`,
  `CREATE TABLE IF NOT EXISTS confirmations (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    token_hash text NOT NULL,
    user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    cart_id uuid NOT NULL REFERENCES carts(id) ON DELETE CASCADE,
    cart_version integer NOT NULL,
    snapshot jsonb NOT NULL,
    subtotal integer NOT NULL,
    delivery_fee integer NOT NULL,
    total integer NOT NULL,
    eta_minutes integer NOT NULL,
    high_value boolean NOT NULL DEFAULT false,
    high_value_ack boolean NOT NULL DEFAULT false,
    over_budget_ack boolean NOT NULL DEFAULT false,
    max_total integer,
    stage text NOT NULL,
    expires_at timestamptz NOT NULL,
    used_at timestamptz,
    superseded_at timestamptz,
    created_at timestamptz NOT NULL DEFAULT now()
  )`,
  `CREATE UNIQUE INDEX IF NOT EXISTS confirmations_hash_idx ON confirmations (token_hash)`,
  `CREATE INDEX IF NOT EXISTS confirmations_user_idx ON confirmations (user_id)`,
  `CREATE TABLE IF NOT EXISTS orders (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    restaurant_id text NOT NULL,
    restaurant_name text NOT NULL,
    status text NOT NULL DEFAULT 'PLACED',
    items jsonb NOT NULL,
    subtotal integer NOT NULL,
    delivery_fee integer NOT NULL,
    total integer NOT NULL,
    address_text text NOT NULL,
    lat double precision NOT NULL,
    lng double precision NOT NULL,
    eta_minutes integer NOT NULL,
    confirmation_id uuid NOT NULL,
    placed_at timestamptz NOT NULL DEFAULT now(),
    cancelled_at timestamptz,
    updated_at timestamptz NOT NULL DEFAULT now()
  )`,
  `CREATE INDEX IF NOT EXISTS orders_user_idx ON orders (user_id, placed_at)`,
  `CREATE TABLE IF NOT EXISTS order_events (
    id serial PRIMARY KEY,
    order_id uuid NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
    status text NOT NULL,
    at timestamptz NOT NULL DEFAULT now()
  )`,
  `CREATE INDEX IF NOT EXISTS order_events_order_idx ON order_events (order_id)`,
  `CREATE TABLE IF NOT EXISTS group_orders (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    code text NOT NULL,
    host_user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    restaurant_id text REFERENCES restaurants(id),
    title text NOT NULL DEFAULT 'Group order',
    status text NOT NULL DEFAULT 'open',
    created_at timestamptz NOT NULL DEFAULT now()
  )`,
  `CREATE UNIQUE INDEX IF NOT EXISTS group_orders_code_idx ON group_orders (code)`,
  `CREATE INDEX IF NOT EXISTS group_orders_host_idx ON group_orders (host_user_id)`,
  `CREATE TABLE IF NOT EXISTS group_order_items (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    group_order_id uuid NOT NULL REFERENCES group_orders(id) ON DELETE CASCADE,
    participant_name text NOT NULL,
    dish_id text NOT NULL REFERENCES dishes(id),
    qty integer NOT NULL DEFAULT 1,
    added_at timestamptz NOT NULL DEFAULT now()
  )`,
  `CREATE INDEX IF NOT EXISTS group_order_items_group_idx ON group_order_items (group_order_id)`,
];
