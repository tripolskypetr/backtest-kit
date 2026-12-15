import { errorData, singleshot } from "functools-kit";
import mongoose, { connect } from "mongoose";
import { getConfig } from "./params";

/**
 * Глобальная валидация required для String (§6): пустая строка `""` — это валидное
 * ЗНАЧЕНИЕ полного документа (дефолт `default: ""`), а НЕ «значения нет». Штатный
 * mongoose-`checkRequired` у String считает `""` отсутствующим (`value.length > 0`),
 * поэтому `create`/upsert с частичным dto (остальные поля добираются дефолтами `""`,
 * §6/UserDbService.create) валится «Path `X` is required». Переопределяем на весь
 * String-тип разом (не по-схемно): required-строка блокирует ТОЛЬКО `null`/`undefined`,
 * а `""` проходит. `v != null` даёт ровно это: `null`→false, `undefined`→false
 * (`undefined == null`), `""`→true. `undefined` остаётся запрещён (§6), пустая строка — ок.
 */
mongoose.Schema.Types.String.checkRequired((value) => value != null);

/** Whether the package dialed the default mongoose connection itself; an application that connected mongoose before the first use keeps the ownership */
let isConnectionOwner = false;

/**
 * The mongoose connection of the package, dialed on first use (see MongoService.waitForInit).
 * Released by `closeMongo` (through `dispose`, which the shutdown of backtest-kit runs once every
 * run has settled). No SIGINT handler: a Ctrl+C is the orchestrator's to handle — stop the runs,
 * then shutdown — and closing the connection under a run that is still finishing would leave its
 * last writes in the mongoose buffer until they time out.
 */
export const getMongo = singleshot(async () => {

  const GLOBAL_CONFIG = getConfig();

  isConnectionOwner = mongoose.connection.readyState === 0;

  const mongo = isConnectionOwner
    ? await connect(GLOBAL_CONFIG.CC_MONGO_CONNECTION_STRING)
    : mongoose;

  mongo.connection.once("error", (err) => {
    console.error(errorData(err));
  });

  return mongo;
});

/**
 * Closes the connection the package opened and forgets it, so the next use connects again.
 * A connection the application opened itself is left to the application.
 */
export const closeMongo = async () => {
  if (!getMongo.hasValue()) {
    return;
  }
  const mongo = await getMongo().catch(() => null);
  getMongo.clear();
  if (!mongo || !isConnectionOwner) {
    return;
  }
  isConnectionOwner = false;
  await mongo.connection.close();
};
