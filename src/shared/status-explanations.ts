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
    "Ohne Abstimmung abgeschlossen, meist weil die Stellungnahme der Verwaltung ausreichte.",
  "Zur Kenntnis genommen":
    "Das Gremium wurde informiert. Eine Entscheidung ist damit nicht gefallen.",
  Vertagt: "Die Beratung wurde auf später verschoben.",
  Weiterverwiesen: "Ein anderes Gremium soll sich zuerst damit befassen.",
  Vorberaten:
    "Ein Gremium hat eine Empfehlung abgegeben. Die Entscheidung trifft ein anderes.",
  Beraten:
    "Das Thema stand auf einer Tagesordnung. Eine Entscheidung ist nicht erfasst.",
  "Zur Beratung vorgesehen":
    "Das Thema steht auf der Tagesordnung einer kommenden Sitzung.",
  Veröffentlicht:
    "Die Vorlage ist öffentlich, eine Beratung ist noch nicht erfasst.",
};
