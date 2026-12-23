// The tinted square icon at the start of a menu row (More, Settings, Admin tools, Shop details).
import { View } from "react-native";

import { Icon, IconName } from "@/src/components/ui";
import { colors } from "@/src/theme";

export function MenuIcon({ name, tint = colors.greenTint, color = colors.green }: { name: IconName; tint?: string; color?: string }) {
  return (
    <View style={{ width: 46, height: 46, borderRadius: 14, backgroundColor: tint, alignItems: "center", justifyContent: "center" }}>
      <Icon name={name} size={26} color={color} />
    </View>
  );
}
