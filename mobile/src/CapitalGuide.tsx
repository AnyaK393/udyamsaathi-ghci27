import { useContext, useEffect, useRef, useState } from "react";
import { Modal, Text, TextInput } from "react-native";
import { setAudioModeAsync, useAudioPlayer } from "expo-audio";
import { File, Paths } from "expo-file-system";
import { useFounder } from "./Founder";
import { Recorder } from "./Recorder";
import { FitReasons } from "./CapitalPlan";
import { Button, Card, colors, Language, Page, useLabel } from "./ui";
import { parseField } from "./services/facts";
import type { SessionClient } from "./services/api";
import {
  missingQuestions,
  planQuestions,
  sensitiveRules,
  type Assessment,
  type CatalogScheme,
} from "./services/schemeCatalog";

function Listen({ client, text }: { client: SessionClient; text: string }) {
  const t = useLabel(),
    { code } = useContext(Language);
  const player = useAudioPlayer(null);
  const clip = useRef<File | null>(null),
    active = useRef(true);
  const [failed, fail] = useState(false),
    [busy, wait] = useState(false);
  useEffect(() => {
    active.current = true;
    return () => {
      active.current = false;
      try {
        if (clip.current?.exists) clip.current.delete();
      } catch {
        /* Already removed */
      }
    };
  }, []);
  async function play() {
    wait(true);
    fail(false);
    try {
      if (!clip.current) {
        const bytes = await client.speak(text, code);
        if (!active.current) return;
        const file = new File(Paths.cache, "capital-" + Date.now() + ".mp3");
        file.write(bytes);
        clip.current = file;
      }
      await setAudioModeAsync({ allowsRecording: false, playsInSilentMode: true });
      if (active.current) {
        player.replace(clip.current.uri);
        player.play();
      }
    } catch {
      fail(true);
    } finally {
      wait(false);
    }
  }
  return (
    <>
      <Button light disabled={busy} title={t("ऐका", "Listen", "सुनें")} onPress={play} />
      {failed && (
        <Text>{t("आवाज उपलब्ध नाही.", "Audio unavailable. Read the text above.", "आवाज़ उपलब्ध नहीं है।")}</Text>
      )}
    </>
  );
}

export function CapitalGuide({
  client,
  row,
  data,
  close,
  explainOnly,
  loading,
}: {
  client: SessionClient;
  row: CatalogScheme;
  data: Assessment;
  close: () => void;
  explainOnly: boolean;
  loading: boolean;
}) {
  const { code } = useContext(Language),
    t = useLabel(),
    { set } = useFounder();
  const fit = data.matches.find((m) => m.scheme_id === row.id)!;
  const [skipped, skip] = useState<string[]>([]),
    [edit, change] = useState("");
  const [value, choose] = useState(""),
    [consent, allow] = useState(false),
    [voice, record] = useState(false);
  const [busy, wait] = useState(false),
    [error, fail] = useState(""),
    [why, show] = useState("");
  const questions: Record<string, string> = {
    business_stage: t(
      "व्यवसाय नवीन आहे की चालू?",
      "Is this a new or existing business?",
      "व्यवसाय नया है या मौजूदा?",
    ),
    business_state: t("व्यवसाय कोणत्या राज्यात आहे?", "Where is your business based?", "व्यवसाय किस राज्य में है?"),
    capital_sector: t("व्यवसायाचे क्षेत्र कोणते?", "Which sector is your business in?", "व्यवसाय का क्षेत्र क्या है?"),
    funding_need_paise: t(
      "एकूण प्रकल्प खर्च किती ₹?",
      "Total project cost in rupees?",
      "कुल परियोजना लागत कितने रुपये है?",
    ),
    own_contribution_paise: t(
      "स्वतः किती रुपये देणार?",
      "How many rupees will you contribute?",
      "आप कितने रुपये लगाएंगे?",
    ),
    tarun_repaid: t(
      "पूर्वीचे तरुण कर्ज पूर्ण फेडले आहे का?",
      "Have you fully repaid a previous Tarun loan?",
      "क्या आपने पिछला तरुण ऋण पूरा चुकाया है?",
    ),
    street_vendor: t("तुम्ही फेरीवाले आहात का?", "Are you a street vendor?", "क्या आप पथ विक्रेता हैं?"),
    vendor_proof: t(
      "वैध विक्री प्रमाणपत्र किंवा शिफारस पत्र आहे का?",
      "Do you have a valid vending certificate or recommendation letter?",
      "क्या आपके पास वैध विक्रय प्रमाणपत्र या सिफारिश पत्र है?",
    ),
    handloom_weaver: t(
      "तुम्ही हातमाग विणकर किंवा विणकाम उद्योजक आहात का?",
      "Are you a handloom weaver or handloom entrepreneur?",
      "क्या आप हथकरघा बुनकर या उद्यमी हैं?",
    ),
    adult: t("वय किमान 18 वर्षे आहे का?", "Are you at least 18?", "क्या आपकी उम्र कम से कम 18 साल है?"),
    traditional_artisan: t(
      "तुम्ही 18 मान्य पारंपरिक व्यवसायांपैकी एकात हाताने व साधनांनी काम करता का?",
      "Do you work with hand tools in one of the 18 recognised traditional trades?",
      "क्या आप 18 मान्य पारंपरिक व्यवसायों में से किसी में हाथ और औज़ारों से काम करते हैं?",
    ),
    self_employed: t(
      "असंघटित क्षेत्रात स्वयंरोजगार करता का?",
      "Are you self-employed in the unorganised sector?",
      "क्या आप असंगठित क्षेत्र में स्वरोज़गार करते हैं?",
    ),
    family_slot: t(
      "कुटुंबातून फक्त तुम्हीच या योजनेचा लाभ घेणार का?",
      "Would you be the only beneficiary in your family (spouses and unmarried children)?",
      "क्या परिवार (पति-पत्नी और अविवाहित बच्चे) में केवल आप इस योजना का लाभ लेंगे?",
    ),
    no_govt_family: t(
      "तुमच्यासह कुटुंबात कोणीही सरकारी सेवेत नाही हे खरे आहे का?",
      "Can you confirm that neither you nor your family members are in government service?",
      "क्या आप पुष्टि करते हैं कि आप और परिवार का कोई सदस्य सरकारी सेवा में नहीं हैं?",
    ),
    credit_history_ok: t(
      "गेल्या पाच वर्षांत पूर्ण फेडलेले मुद्रा किंवा स्वनिधी वगळता तत्सम सरकारी व्यवसाय कर्ज घेतलेले नाही का?",
      "Can you confirm no similar government business loan in the last five years, excluding fully repaid MUDRA or SVANidhi loans?",
      "क्या पिछले पाँच वर्षों में पूरी तरह चुकाए मुद्रा या स्वनिधि ऋण के अलावा कोई समान सरकारी व्यवसाय ऋण नहीं लिया?",
    ),
    community_confirmed: t(
      "लिडकॉमच्या अनुसूचित जातीच्या चर्मकार समुदायाची अट पूर्ण करता का?",
      "Do you meet LIDCOM’s Scheduled Caste Charmakar community condition?",
      "क्या आप लिडकॉम की अनुसूचित जाति चर्मकार समुदाय की शर्त पूरी करते हैं?",
    ),
  };
  const rule =
    edit ||
    (!explainOnly && missingQuestions(data, fit).find((k) => !skipped.includes(k) && questions[k])) ||
    "";
  const sensitive = sensitiveRules.has(rule);
  const amount = rule.endsWith("_paise");
  const yes = t("होय", "Yes", "हाँ"),
    no = t("नाही", "No", "नहीं");
  const options: Record<string, Record<string, string>> = {
    business_stage: { new: t("नवीन", "New", "नया"), existing: t("चालू", "Existing", "मौजूदा") },
    business_state: {
      MH: t("महाराष्ट्र", "Maharashtra", "महाराष्ट्र"),
      other: t("इतर", "Other state", "अन्य राज्य"),
    },
    capital_sector: {
      manufacturing: t("उत्पादन", "Manufacturing", "निर्माण"),
      services: t("सेवा", "Services", "सेवाएँ"),
      trade: t("व्यापार", "Trade", "व्यापार"),
      allied: t("शेतीपूरक", "Allied agriculture", "कृषि से जुड़ा"),
      other: t("इतर", "Other", "अन्य"),
    },
  };
  const choices = options[rule] ?? { yes, no };
  const reset = () => {
    choose("");
    change("");
    allow(false);
    record(false);
    fail("");
    show("");
  };
  const unavailable = t("पुन्हा प्रयत्न करा.", "Please retry.", "फिर कोशिश करें।");
  useEffect(() => {
    if (rule || loading) return;
    let active = true;
    client
      .explainFit(row.id, data.profile_revision, code)
      .then((r) => {
        if (active) show(r.text);
      })
      .catch(() => {
        if (active) fail(unavailable);
      });
    return () => {
      active = false;
    };
  }, [loading, rule, row.id, client, data.profile_revision, code, unavailable]);
  async function save() {
    const answer = amount ? parseField(rule, value) : value;
    if (amount && (typeof answer !== "number" || answer > 1e10))
      return fail(t("रक्कम तपासा", "Check the amount", "राशि जाँचें"));
    wait(true);
    try {
      const next = planQuestions.includes(rule)
        ? await client.saveCapitalPlan({ [rule]: answer }, data.profile_revision)
        : await client.answerFit(
            row.id,
            rule,
            value === "clear" ? null : value === "yes",
            consent,
            data.profile_revision,
          );
      reset();
      set((current) =>
        current?.founder_id === next.founder_id && current.profile_revision < next.profile_revision
          ? next
          : current,
      );
    } catch (e) {
      fail(
        e instanceof Error && "status" in e && e.status === 409
          ? t(
              "माहिती बदलली. बंद करून पुन्हा उघडा.",
              "Profile changed. Close and reopen.",
              "जानकारी बदली। बंद करके फिर खोलें।",
            )
          : unavailable,
      );
    } finally {
      wait(false);
    }
  }
  return (
    <Modal
      visible
      animationType="slide"
      onRequestClose={() => {
        if (!busy) close();
      }}
    >
      <Page showHeader={false}>
        <Button light disabled={busy} title={t("बंद करा", "Close", "बंद करें")} onPress={close} />
        <Card title={row.name[code]}>
          {loading ? (
            <Text>{t("तपासत आहोत…", "Updating matches…", "जाँच जारी है…")}</Text>
          ) : rule ? (
            <>
              {value === "clear" ? (
                <Text>{questions[rule]}</Text>
              ) : sensitive && !consent ? (
                <>
                  <Text>{questions[rule]}</Text>
                  <Text>
                    {t(
                      "ऐच्छिक वैयक्तिक माहिती फक्त पात्रता तपासण्यासाठी खात्यात जतन करू का? उत्तर AI ला पाठवले जाणार नाही.",
                      "Allow this optional personal answer to be saved in your account for eligibility checks? It stays out of AI requests.",
                      "पात्रता के लिए यह वैकल्पिक निजी उत्तर खाते में सहेजने दें? उत्तर AI को नहीं भेजा जाएगा।",
                    )}
                  </Text>
                  <Button title={t("संमती आहे", "I agree", "मैं सहमत हूँ")} onPress={() => allow(true)} />
                </>
              ) : (
                <>
                  <Text style={{ fontSize: 18, color: colors.heading }}>{questions[rule]}</Text>
                  {!voice && !sensitive && <Listen key={rule} client={client} text={questions[rule]} />}
                  {amount ? (
                    <TextInput
                      accessibilityLabel={questions[rule]}
                      value={value}
                      editable={!busy}
                      onChangeText={choose}
                      placeholder="₹"
                      keyboardType="decimal-pad"
                      style={{ padding: 14, borderWidth: 1, borderColor: colors.border, borderRadius: 10 }}
                    />
                  ) : (
                    Object.entries(choices).map(([key, label]) => (
                      <Button
                        key={key}
                        disabled={busy}
                        light={value !== key}
                        title={label}
                        onPress={() => choose(key)}
                      />
                    ))
                  )}
                  {!sensitive && !voice && (
                    <Button
                      light
                      title={t(
                        "नमुना आवाज पाठवण्यास संमती",
                        "Allow cloud transcription of demo audio",
                        "नमूना आवाज़ भेजने की अनुमति दें",
                      )}
                      onPress={() => record(true)}
                    />
                  )}
                  {voice && (
                    <Recorder
                      disabled={busy}
                      upload={async (uri, bytes) => {
                        wait(true);
                        try {
                          const text = (await client.transcribe(uri, code, bytes))
                            .trim()
                            .replace(/[।!?]$|\.$/, "");
                          const selected = amount
                            ? text.replace(/[₹, ]/g, "")
                            : Object.keys(choices).find(
                                (k) => choices[k].toLowerCase() === text.toLowerCase(),
                              );
                          choose(selected ?? "");
                          fail(selected ? "" : t("पर्याय निवडा", "Select an option", "विकल्प चुनें"));
                          return true;
                        } catch {
                          fail(unavailable);
                          return false;
                        } finally {
                          wait(false);
                        }
                      }}
                    />
                  )}
                </>
              )}
              {edit && value !== "clear" && (
                <Button
                  light
                  disabled={busy}
                  title={t("उत्तर हटवा", "Remove answer", "उत्तर हटाएँ")}
                  onPress={() => choose("clear")}
                />
              )}
              {!!value && (
                <Button
                  disabled={busy}
                  title={
                    value === "clear"
                      ? t("हटवण्याची पुष्टी", "Confirm removal", "हटाने की पुष्टि")
                      : t("पुष्टी करून जतन करा", "Confirm and save", "पुष्टि करके सेव करें")
                  }
                  onPress={save}
                />
              )}
              <Button
                light
                disabled={busy}
                title={edit ? t("रद्द करा", "Cancel", "रद्द करें") : t("वगळा", "Skip", "छोड़ें")}
                onPress={() => {
                  skip([...skipped, rule]);
                  reset();
                }}
              />
            </>
          ) : (
            <>
              <FitReasons fit={fit} open />
              {!!why && <Text>{why}</Text>}
              {!!why && !fit.checks.some((c) => sensitiveRules.has(c.rule)) && (
                <Listen client={client} text={why} />
              )}
              {fit.checks
                .filter((c) => c.result !== "unknown" && questions[c.rule])
                .map((c) => (
                  <Button
                    key={c.rule}
                    light
                    title={t("बदला", "Edit", "बदलें") + " · " + questions[c.rule]}
                    onPress={() => change(c.rule)}
                  />
                ))}
            </>
          )}
          {!!error && <Text style={{ color: colors.error }}>{error}</Text>}
        </Card>
      </Page>
    </Modal>
  );
}
