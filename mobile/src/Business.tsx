import { useState } from "react";
import { Pressable, Text, TextInput, View } from "react-native";
import { Button, Card, Feedback, green, Page, useLabel } from "./ui";
import { storeFixture } from "./Voice";
import type { Fields, Profile, SessionClient } from "./services/api";
import { display, parseField } from "./services/facts";
import {
  example,
  inputs,
  readEstimate,
  readTasks,
  reviseFixture,
  sampleEstimate,
  type Estimate,
  type Task,
} from "./services/business";

const keys = Object.keys(inputs) as (keyof typeof inputs)[];
const labels = (fields: Record<string, unknown>) =>
  Object.fromEntries(keys.map((k) => [k, display(k, fields[k])]));
const money = (n: number) =>
  (n < 0 ? "−" : "") +
  "₹" +
  (Math.abs(n) / 100).toLocaleString("en-IN", { maximumFractionDigits: 2 });

function Results({ result: r }: { result: Estimate }) {
  const t = useLabel();
  const loss = r.unit_contribution_paise < 0;
  return (
    <Card title={t("मासिक अंदाज", "Monthly estimate")}>
      <Text>
        {t("प्रति पाकीट खर्च", "Variable cost per pack")} ·{" "}
        {money(r.unit_variable_cost_paise)}
      </Text>
      <Text
        style={{
          fontSize: 24,
          fontWeight: "700",
          color: loss ? "#a32420" : green,
        }}
      >
        {loss
          ? t("प्रति पाकीट तूट", "Shortfall per pack")
          : t("प्रति पाकीट योगदान", "Contribution per pack")}{" "}
        · {money(r.unit_contribution_paise)}
      </Text>
      {r.margin_percent != null && (
        <Text>
          {t("योगदानाचे प्रमाण", "Contribution margin")} · {r.margin_percent}%
        </Text>
      )}
      <Text>
        {t("स्थिर खर्चापूर्वी योगदान", "Contribution before fixed costs")} ·{" "}
        {money(r.monthly_contribution_paise)}
      </Text>
      <Text>
        {t("मासिक स्थिर खर्च", "Monthly fixed costs")} ·{" "}
        {money(r.fixed_cost_paise)}
      </Text>
      {r.operating_surplus_paise != null && (
        <Text>
          {t("स्थिर खर्चानंतर अंदाजे शिल्लक", "Estimated operating surplus")} ·{" "}
          {money(r.operating_surplus_paise)}
        </Text>
      )}
      <Text style={{ fontWeight: "700" }}>
        {r.break_even_units === null
          ? t("या किंमतीत खर्च भरून निघत नाही.", "No break-even at this price.")
          : t("खर्च भरून काढण्यासाठी दरमहा पाकिटे", "Break-even packs per month") +
            " · " +
            r.break_even_units}
      </Text>
      {!!r.assumption && <Text>{r.assumption}</Text>}
      {r.warnings
        .filter((w) => w !== "PROJECTED_NOT_GUARANTEED")
        .map((w) => (
          <Text key={w}>{w}</Text>
        ))}
      <Text>
        {t(
          "विक्रीचा अंदाज आहे. मागणीची हमी नाही. कर आणि कर्जाचा खर्च वगळला आहे.",
          "Projected sales only. Demand is unverified. Excludes taxes and financing costs.",
        )}
      </Text>
    </Card>
  );
}

function examples(t: ReturnType<typeof useLabel>, done: string[]): Task[] {
  return [
    [
      "batch",
      t("परवानगी घेऊन थोडे नमुने बनवा", "Make a small permitted sample batch"),
      t("खर्च तपासा", "Check actual costs"),
      t("आज", "Today"),
    ],
    [
      "quotes",
      t("पॅकिंगचे दोन दर मिळवा", "Get two food-grade packaging quotes"),
      t("सुरक्षित पर्यायांची तुलना करा", "Compare safe options"),
      t("२ दिवसांत", "Within two days"),
    ],
    [
      "demand",
      t(
        "पाच ग्राहकांना किंमत विचारा",
        "Test the price with five potential buyers",
      ),
      t("मागणी तपासा", "Check willingness to pay"),
      t("या आठवड्यात", "This week"),
    ],
  ].map(([id, title, why, timeframe]) => ({
    id,
    title,
    why,
    timeframe,
    status: done.includes(id) ? "completed" : "pending",
  }));
}

export function Business({
  profile,
  client,
  save,
  back,
}: {
  profile: Profile;
  client: SessionClient | null;
  save: (p: Profile) => void;
  back: () => void;
}) {
  const t = useLabel();
  const [draft, set] = useState(() => labels(profile.confirmed_fields));
  const [preview, show] = useState<{ result: Estimate; fields: Fields } | null>(
    null,
  );
  const [saved, mark] = useState(false);
  const [reply, say] = useState("");
  const [tasks, list] = useState<Task[]>([]);
  const [busy, wait] = useState(false);
  const [error, fail] = useState("");
  function change(next: typeof draft) {
    set(next);
    show(null);
    mark(false);
    fail("");
    list([]);
    say("");
  }
  async function run(action: () => Promise<void>) {
    wait(true);
    fail("");
    try {
      await action();
    } catch (e) {
      const code = e instanceof Error ? e.message : "";
      fail(
        code === "SAMPLE"
          ? t(
              "नमुन्यात फक्त दिलेले खर्च आणि ₹५० किंवा ₹६५ किंमत वापरा.",
              "Offline examples require sample costs, volume and ₹50 or ₹65.",
            )
          : code === "STALE"
            ? t(
                "आवृत्ती बदलली. पुन्हा लॉगिन करा.",
                "Profile changed. Sign in again.",
              )
            : t(
                "प्रक्रिया पूर्ण झाली नाही. पुन्हा प्रयत्न करा.",
                "Could not complete this step. Retry or sign in again.",
              ),
      );
    } finally {
      wait(false);
    }
  }
  async function analyze(values = draft) {
    const fields: Fields = {};
    for (const k of keys) {
      const v = parseField(k, values[k]);
      if (v === null) {
        fail(
          t(inputs[k][0], inputs[k][1]) +
            " · " +
            t("योग्य मूल्य भरा", "Enter a valid value"),
        );
        return;
      }
      fields[k] = v;
    }
    const rev = profile.profile_revision;
    const result = client
      ? readEstimate(await client.analyze(fields, rev), fields, rev)
      : sampleEstimate(fields);
    show({ result, fields });
    if (keys.every((k) => profile.confirmed_fields[k] === fields[k])) {
      mark(true);
      if (client) list(readTasks(await client.tasks()));
    }
  }
  async function actions(p: Profile) {
    if (!client || !preview) return;
    const response = await client.respond(preview.fields, p.profile_revision);
    if (typeof response.text !== "string") throw Error();
    say(response.text);
    list(readTasks(await client.tasks()));
  }
  async function confirm() {
    if (!preview) return;
    const p = client
      ? await client.confirm(preview.fields, profile.profile_revision)
      : reviseFixture(profile, preview.fields);
    if (!client) storeFixture(p);
    save(p);
    mark(true);
    await actions(p);
  }
  const rows = client ? tasks : examples(t, profile.fixture_tasks ?? []);
  async function toggle(task: Task) {
    const status = task.status === "completed" ? "pending" : "completed";
    if (client) {
      await client.updateTask(task.id, status);
      const updated = readTasks(await client.tasks());
      if (!updated.some((r) => r.id === task.id && r.status === status))
        throw Error();
      list(updated);
    } else {
      const fixture_tasks = rows
        .filter((r) =>
          r.id === task.id ? status === "completed" : r.status === "completed",
        )
        .map((r) => r.id);
      const next = { ...profile, fixture_tasks };
      storeFixture(next);
      save(next);
    }
  }
  return (
    <Page>
      <Button
        light
        disabled={busy}
        title={t("प्रोफाइलकडे परत", "Back to profile")}
        onPress={back}
      />
      <Card title={t("खर्च आणि किंमत", "Costs and price")}>
        <Text>
          {client
            ? t("थेट · अंदाज", "Live · estimate")
            : t(
                "ऑफलाइन नमुना · सुनीताचे पापड",
                "Offline sample · Sunita’s papads",
              )}
        </Text>
        <Text>
          {t("जतन केलेली किंमत", "Saved price")} · ₹
          {display("price_paise", profile.confirmed_fields.price_paise)}
        </Text>
        {!client && (
          <Button
            light
            disabled={busy}
            title={t("नमुना खर्च आणि विक्री भरा", "Load sample costs and volume")}
            onPress={() =>
              change({ ...labels(example), price_paise: draft.price_paise })
            }
          />
        )}
        <Text>
          {t("प्रति पाकीट खर्च आणि किंमत (₹)", "Costs and price per pack (₹)")}
        </Text>
        {keys.map((k) => {
          const [mr, en] = inputs[k];
          const label = t(mr, en) + (k === "fixed_cost_paise" ? " (₹)" : "");
          return (
            <View key={k} style={{ gap: 6 }}>
              <Text>{label}</Text>
              <TextInput
                accessibilityLabel={label}
                editable={!busy}
                value={draft[k]}
                keyboardType={
                  k === "expected_units" ? "number-pad" : "decimal-pad"
                }
                onChangeText={(value) => change({ ...draft, [k]: value })}
                style={{
                  fontSize: 18,
                  minHeight: 50,
                  borderWidth: 1,
                  borderColor: "#67857e",
                  padding: 12,
                  borderRadius: 10,
                }}
              />
            </View>
          );
        })}
        <Text>
          {t(
            "खर्च नसल्यास ० भरा. विक्री पूर्ण संख्येत भरा.",
            "Enter zero for no cost. Use whole packs for volume.",
          )}
        </Text>
        {!preview && (
          <Button
            disabled={busy}
            title={t("अंदाज पहा", "Preview estimate")}
            onPress={() => run(() => analyze())}
          />
        )}
      </Card>
      {preview && (
        <>
          <Results result={preview.result} />
          <Button
            light
            disabled={busy}
            title={
              preview.fields.price_paise === 6500
                ? t("₹५० तपासा", "Try ₹50")
                : t("₹६५ तपासा", "Try ₹65")
            }
            onPress={() => {
              const next = {
                ...draft,
                price_paise: preview.fields.price_paise === 6500 ? "50" : "65",
              };
              change(next);
              void run(() => analyze(next));
            }}
          />
          {!saved ? (
            <Button
              disabled={busy}
              title={t(
                "खर्च, किंमत आणि विक्रीचा अंदाज जतन करा",
                "Confirm costs, price and projected volume",
              )}
              onPress={() => run(confirm)}
            />
          ) : (
            <Card title={t("जतन झाले · पुढील कृती", "Saved · next actions")}>
              {!!reply && <Text>{reply}</Text>}
              {rows.map((row) => {
                const checked = row.status === "completed";
                return (
                  <Pressable
                    key={row.id}
                    accessibilityRole="checkbox"
                    accessibilityState={{ checked, disabled: busy }}
                    disabled={busy}
                    onPress={() => run(() => toggle(row))}
                    style={{
                      gap: 6,
                      minHeight: 56,
                      padding: 12,
                      backgroundColor: checked ? "#dcece4" : "#f7f5ee",
                      borderRadius: 12,
                    }}
                  >
                    <Text
                      style={{ fontSize: 17, fontWeight: "700", color: green }}
                    >
                      {checked ? "☑" : "☐"} {row.title}
                    </Text>
                    <Text>
                      {row.why} · {row.timeframe}
                    </Text>
                  </Pressable>
                );
              })}
              {client && !rows.length && !busy && (
                <Button
                  light
                  title={t("कृती पुन्हा पहा", "Reload actions")}
                  onPress={() => run(() => actions(profile))}
                />
              )}
              <Button
                disabled={busy}
                title={t("प्रोफाइल पहा", "View profile")}
                onPress={back}
              />
            </Card>
          )}
        </>
      )}
      <Feedback busy={busy} error={error} />
    </Page>
  );
}
