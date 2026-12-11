import { DateTimePickerAndroid } from '@react-native-community/datetimepicker';
import { Stack } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { Platform, ScrollView, View } from 'react-native';

import { Button, Chip, Empty, Fab, Field, Group, IconButton, Row, Sheet } from '../components/ui';
import { showAlert } from '../lib/dialog';
import {
  addReminder, askForReminderPermissions, bringBack, checkOff, clearDone, removeReminder, updateReminder,
} from '../lib/reminders';
import { bucketOf, formatDue, nextDue, REPEAT_LABELS, type Bucket } from '../lib/reminder-times';
import { remindersStore } from '../lib/store';
import type { Reminder, Repeat } from '../lib/types';
import { useColors } from '../theme';

const REPEATS: Repeat[] = ['none', 'daily', 'weekly', 'monthly'];
const SECTIONS: { bucket: Bucket; title: string }[] = [
  { bucket: 'overdue', title: 'Overdue' },
  { bucket: 'dueToday', title: 'Today' },
  { bucket: 'upcoming', title: 'Upcoming' },
  { bucket: 'done', title: 'Done' },
];

type Draft = { id?: string; title: string; note: string; at: number; repeat: Repeat };

/** The next whole hour, so a new reminder starts at a sensible time. */
function defaultTime() {
  const d = new Date();
  d.setMinutes(0, 0, 0);
  d.setHours(d.getHours() + 1);
  return d.getTime();
}

function atHour(daysAhead: number, hour: number) {
  const d = new Date();
  d.setDate(d.getDate() + daysAhead);
  d.setHours(hour, 0, 0, 0);
  return d.getTime();
}

function pick(mode: 'date' | 'time', current: number, apply: (next: number) => void) {
  if (Platform.OS !== 'android') return;
  DateTimePickerAndroid.open({
    value: new Date(current),
    mode,
    is24Hour: false,
    onValueChange: (_event, date) => {
      const next = new Date(current);
      if (mode === 'date') next.setFullYear(date.getFullYear(), date.getMonth(), date.getDate());
      else next.setHours(date.getHours(), date.getMinutes(), 0, 0);
      apply(next.getTime());
    },
  });
}

function ReminderRow({ reminder, now, onEdit }: { reminder: Reminder; now: number; onEdit: () => void }) {
  const colors = useColors();
  const bucket = bucketOf(reminder, now);
  const due = nextDue(reminder);
  const when = due === null ? formatDue(reminder.at, now) : formatDue(due, now);
  const repeat = reminder.repeat === 'none' ? '' : ` · ${REPEAT_LABELS[reminder.repeat]}`;
  return (
    <Row
      title={reminder.title}
      subtitle={`${when}${repeat}${reminder.note ? ` · ${reminder.note}` : ''}`}
      onPress={onEdit}
      left={
        <IconButton
          icon={bucket === 'done' ? 'checkmark-circle' : 'ellipse-outline'}
          label={bucket === 'done' ? 'Mark as not done' : 'Mark as done'}
          color={bucket === 'done' ? colors.success : bucket === 'overdue' ? colors.danger : colors.muted}
          onPress={() => (bucket === 'done' ? bringBack(reminder.id) : checkOff(reminder.id))}
        />
      }
    />
  );
}

export default function RemindersScreen() {
  const reminders = remindersStore.use();
  const [draft, setDraft] = useState<Draft | null>(null);
  const [now, setNow] = useState(() => Date.now());
  // Moves reminders between Overdue / Today / Upcoming as time passes.
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 30000);
    return () => clearInterval(timer);
  }, []);

  const sections = useMemo(() => {
    const t = now;
    return SECTIONS.map(({ bucket, title }) => ({
      title,
      items: reminders
        .filter((r) => bucketOf(r, t) === bucket)
        .sort((a, b) => (nextDue(a) ?? a.at) - (nextDue(b) ?? b.at)),
    })).filter((s) => s.items.length);
  }, [reminders, now]);

  const hasDone = reminders.some((r) => r.done);

  const open = (reminder?: Reminder) => {
    void askForReminderPermissions();
    setDraft(
      reminder
        ? { id: reminder.id, title: reminder.title, note: reminder.note ?? '', at: reminder.at, repeat: reminder.repeat }
        : { title: '', note: '', at: defaultTime(), repeat: 'none' },
    );
  };

  const save = () => {
    if (!draft) return;
    const title = draft.title.trim();
    if (!title) {
      showAlert('Add a title', 'Say what the reminder is for.');
      return;
    }
    const value = { title, note: draft.note.trim() || undefined, at: draft.at, repeat: draft.repeat };
    if (draft.id) updateReminder(draft.id, value);
    else addReminder(value);
    setDraft(null);
  };

  const remove = () => {
    const id = draft?.id;
    if (!id) return;
    showAlert('Delete reminder?', undefined, [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Delete', style: 'destructive', onPress: () => { removeReminder(id); setDraft(null); } },
    ]);
  };

  const change = (patch: Partial<Draft>) => setDraft((d) => (d ? { ...d, ...patch } : d));
  const when = draft ? new Date(draft.at) : null;

  return (
    <>
      <Stack.Screen
        options={{
          title: 'Reminders',
          headerRight: () =>
            hasDone ? (
              <IconButton
                icon="trash-outline"
                label="Clear done reminders"
                onPress={() =>
                  showAlert('Clear done reminders?', undefined, [
                    { text: 'Cancel', style: 'cancel' },
                    { text: 'Clear', style: 'destructive', onPress: clearDone },
                  ])
                }
              />
            ) : null,
        }}
      />
      {sections.length ? (
        <ScrollView contentContainerStyle={{ paddingBottom: 120 }} showsVerticalScrollIndicator={false}>
          {sections.map((section) => (
            <Group key={section.title} title={section.title}>
              {section.items.map((r) => (
                <ReminderRow key={r.id} reminder={r} now={now} onEdit={() => open(r)} />
              ))}
            </Group>
          ))}
        </ScrollView>
      ) : (
        <Empty icon="time-outline" title="No reminders" detail="Add one and Yomi will notify you at that time, even when the app is closed." />
      )}
      <Fab icon="add" label="Add reminder" onPress={() => open()} />

      <Sheet visible={!!draft} title={draft?.id ? 'Edit reminder' : 'New reminder'} onClose={() => setDraft(null)}>
        {draft && when ? (
          <View style={{ gap: 12 }}>
            <Field label="Title" value={draft.title} onChangeText={(title) => change({ title })} placeholder="What should I remind you about?" autoFocus={!draft.id} />
            <Field label="Note (optional)" value={draft.note} onChangeText={(note) => change({ note })} placeholder="Extra details" />
            <View style={{ flexDirection: 'row', gap: 8 }}>
              <View style={{ flex: 1 }}>
                <Button
                  quiet
                  label={when.toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' })}
                  onPress={() => pick('date', draft.at, (at) => change({ at }))}
                />
              </View>
              <View style={{ flex: 1 }}>
                <Button
                  quiet
                  label={when.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })}
                  onPress={() => pick('time', draft.at, (at) => change({ at }))}
                />
              </View>
            </View>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
              <Chip label="In 1 hour" onPress={() => change({ at: Date.now() + 3600000 })} />
              <Chip label="This evening" onPress={() => change({ at: atHour(0, 18) > Date.now() ? atHour(0, 18) : atHour(1, 18) })} />
              <Chip label="Tomorrow 9 AM" onPress={() => change({ at: atHour(1, 9) })} />
            </View>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
              {REPEATS.map((repeat) => (
                <Chip key={repeat} label={REPEAT_LABELS[repeat]} active={draft.repeat === repeat} onPress={() => change({ repeat })} />
              ))}
            </View>
            <Button label="Save" onPress={save} />
            {draft.id ? <Button quiet label="Delete" onPress={remove} /> : null}
          </View>
        ) : null}
      </Sheet>
    </>
  );
}
