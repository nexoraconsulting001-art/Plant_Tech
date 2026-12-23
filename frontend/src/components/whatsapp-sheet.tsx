// More > Settings > WhatsApp app: which WhatsApp opens for bills, quotes and messages on this phone (src/whatsapp.ts).
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";

import { OptionRow, Sheet } from "@/src/components/sheet";
import { getWhatsAppChoice, setWhatsAppChoice, WhatsAppChoice } from "@/src/whatsapp";

export function useWhatsAppChoice() {
  const { t } = useTranslation();
  const [choice, setChoice] = useState<WhatsAppChoice>("whatsapp");
  useEffect(() => {
    getWhatsAppChoice().then(setChoice);
  }, []);
  const label = choice === "business" ? t("WhatsApp Business") : choice === "ask" ? t("Ask each time") : t("WhatsApp");
  return { choice, label, set: (c: WhatsAppChoice) => { setChoice(c); return setWhatsAppChoice(c); } };
}

export function WhatsAppSheet({ visible, onClose, choice, onPick }: {
  visible: boolean; onClose: () => void; choice: WhatsAppChoice; onPick: (c: WhatsAppChoice) => void;
}) {
  const { t } = useTranslation();
  const options: { c: WhatsAppChoice; label: string; sub?: string }[] = [
    { c: "whatsapp", label: t("WhatsApp") },
    { c: "business", label: t("WhatsApp Business") },
    { c: "ask", label: t("Ask each time") },
  ];
  return (
    <Sheet visible={visible} onClose={onClose} title={t("WhatsApp app")} testID="whatsapp-sheet">
      {options.map((o) => (
        <OptionRow key={o.c} label={o.label} selected={choice === o.c} icon="whatsapp" testID={`whatsapp-${o.c}`}
          onPress={() => { onPick(o.c); onClose(); }} />
      ))}
    </Sheet>
  );
}
