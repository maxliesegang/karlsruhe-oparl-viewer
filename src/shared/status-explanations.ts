/**
 * One plain sentence per label in `PAPER_STATUS_LABELS`, for the help page. A
 * test keeps the two in step.
 */
export const STATUS_EXPLANATIONS: Readonly<Record<string, string>> = {
  Beschlossen: "Das zuständige Gremium hat zugestimmt.",
  "Teilweise beschlossen":
    "Ein Teil wurde angenommen, ein anderer abgelehnt oder geändert.",
  Abgelehnt: "Das zuständige Gremium hat dagegen gestimmt.",
  Zurückgezogen:
    "Wer die Vorlage eingebracht hat, hat sie wieder zurückgenommen.",
  Erledigt:
    "Ohne Abstimmung abgeschlossen, meist nach einer Stellungnahme der Verwaltung.",
  "Zur Kenntnis genommen":
    "Das Gremium wurde informiert und hat nichts entschieden.",
  Vertagt: "Die Beratung wurde auf später verschoben.",
  Weiterverwiesen: "Zuerst soll ein anderes Gremium darüber beraten.",
  Vorberaten:
    "Ein Gremium hat eine Empfehlung abgegeben. Die Entscheidung trifft ein anderes.",
  Beraten:
    "Die Vorlage stand auf einer Tagesordnung. Ein Ergebnis ist nicht eingetragen.",
  "Zur Beratung vorgesehen":
    "Die Vorlage steht auf der Tagesordnung einer kommenden Sitzung.",
  Veröffentlicht:
    "Die Vorlage ist öffentlich, eine Beratung ist noch nicht eingetragen.",
};
