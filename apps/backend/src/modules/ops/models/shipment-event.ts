import { model } from "@medusajs/framework/utils";

/**
 * Shiprocket tracking/status history (`DATABASE_SCHEMA.md` §5.5).
 */
export const ShipmentEvent = model.define("shipment_event", {
  id: model.id({ prefix: "shpe" }).primaryKey(),
  order_id: model.text(),
  fulfillment_id: model.text().nullable(),
  shiprocket_shipment_id: model.text().nullable(),
  awb: model.text().nullable(),
  courier: model.text().nullable(),
  status: model.text(),
  event_at: model.dateTime(),
  payload: model.json().nullable(),
});

export default ShipmentEvent;
