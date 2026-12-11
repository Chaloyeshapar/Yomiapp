import { Button, Dialog } from 'panelui-native';
import { useEffect, useSyncExternalStore } from 'react';
import { Keyboard, ScrollView, useWindowDimensions, View } from 'react-native';

import { closeDialog, currentDialog, subscribeDialogs } from '../lib/dialog';
import { useColors } from '../theme';
import { Icon } from './ui';

/** Draws the app's confirmations and notices in the current theme. Mounted once, at the root. */
export function DialogHost() {
  const dialog = useSyncExternalStore(subscribeDialogs, currentDialog, currentDialog);
  const colors = useColors();
  const { height } = useWindowDimensions();

  useEffect(() => {
    if (dialog) Keyboard.dismiss();
  }, [dialog?.id]);

  if (!dialog) return null;

  const risky = dialog.buttons.find((b) => b.style === 'destructive');
  const destructive = !!risky;
  // Dismissing (back button or a tap outside) never runs an action other than "cancel".
  const dismiss = () => closeDialog(dialog.id, dialog.buttons.find((b) => b.style === 'cancel'));
  // The way out sits on the left, the action on the right.
  const buttons = [...dialog.buttons].sort((a, b) => Number(b.style === 'cancel') - Number(a.style === 'cancel'));

  return (
    <Dialog key={dialog.id} open onOpenChange={(open) => { if (!open) dismiss(); }}>
      <Dialog.Content className="items-center gap-2 rounded-3xl">
        <View
          className="mb-1 h-12 w-12 items-center justify-center rounded-full bg-muted"
          importantForAccessibility="no-hide-descendants">
          <Icon
            name={risky ? (/delete|remove|clear|cancel/i.test(risky.text) ? 'trash-outline' : 'warning-outline') : buttons.length > 1 ? 'help-circle-outline' : 'information-circle-outline'}
            color={destructive ? colors.danger : colors.primary}
          />
        </View>
        <Dialog.Title className="text-center">{dialog.title}</Dialog.Title>
        {dialog.message ? (
          <ScrollView style={{ maxHeight: height * 0.4, flexGrow: 0, alignSelf: 'stretch' }}>
            <Dialog.Description className="text-center">{dialog.message}</Dialog.Description>
          </ScrollView>
        ) : null}
        <View className="mt-3 flex-row flex-wrap gap-2 self-stretch">
          {buttons.map((button, i) => (
            <View key={`${button.text}:${i}`} style={{ flexGrow: 1, flexBasis: 110 }}>
              <Button
                fullWidth
                variant={button.style === 'destructive' ? 'destructive' : button.style === 'cancel' || i < buttons.length - 1 ? 'secondary' : 'primary'}
                onPress={() => closeDialog(dialog.id, button)}>
                {button.text}
              </Button>
            </View>
          ))}
        </View>
      </Dialog.Content>
    </Dialog>
  );
}
