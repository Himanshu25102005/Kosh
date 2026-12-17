import { useCallback, useState } from "react";
import { StyleSheet, Switch, Text, View } from "react-native";
import { Stack, router, useFocusEffect } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { useBalanceVisibility } from "@/components/BalanceVisibilityContext";
import { Button } from "@/components/Button";
import { Card } from "@/components/Card";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { FormInput } from "@/components/FormInput";
import { IconButton } from "@/components/IconButton";
import { KoshBrand } from "@/components/KoshBrand";
import { ScreenContainer } from "@/components/ScreenContainer";
import { ScreenHeader } from "@/components/ScreenHeader";
import { SectionHeader } from "@/components/SectionHeader";
import { useToast } from "@/components/ToastContext";
import {
  createBackup,
  deleteLocalBackup,
  ensureDailyBackup,
  exportBackup,
  listLocalBackups,
  pickAndImportBackup,
  pruneLocalBackups,
  shareBackup,
  writeBackupFile,
  type LiteBackup,
  type LocalBackupFile,
} from "@/repositories/backupRepository";
import {
  clearAIApiKey,
  DEFAULT_AI_CONFIG,
  getAIApiKey,
  getAIConfig,
  setAIApiKey,
  setAIConfig,
} from "@/services/aiProvider";
import { haptics } from "@/services/haptics";
import { colors, radii, spacing, typography } from "@/theme";

export default function ProfileSettingsScreen() {
  const { hidden, toggleHidden } = useBalanceVisibility();
  const { showToast } = useToast();

  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [lastBackup, setLastBackup] = useState<LiteBackup>();
  const [localFiles, setLocalFiles] = useState<LocalBackupFile[]>([]);
  const [latestUri, setLatestUri] = useState("");
  const [deleteTarget, setDeleteTarget] = useState<LocalBackupFile | null>(null);

  const [aiEnabled, setAiEnabled] = useState(false);
  const [aiBaseUrl, setAiBaseUrl] = useState(DEFAULT_AI_CONFIG.baseUrl);
  const [savedBaseUrl, setSavedBaseUrl] = useState(DEFAULT_AI_CONFIG.baseUrl);
  const [aiModel, setAiModel] = useState(DEFAULT_AI_CONFIG.model);
  const [aiKeyInput, setAiKeyInput] = useState("");
  const [hasStoredKey, setHasStoredKey] = useState(false);
  const [aiTesting, setAiTesting] = useState(false);

  const load = useCallback(async () => {
    try {
      const [files, cfg, storedKey] = await Promise.all([
        ensureDailyBackup().catch(() => [] as LocalBackupFile[]),
        getAIConfig(),
        getAIApiKey(),
      ]);
      setLocalFiles(files);
      setAiEnabled(cfg.enabled);
      setAiBaseUrl(cfg.baseUrl);
      setSavedBaseUrl(cfg.baseUrl);
      setAiModel(cfg.model);
      setHasStoredKey(Boolean(storedKey));
    } catch {
      // Web or unsupported file system.
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );

  async function handleExport() {
    try {
      setBusy("export");
      setError("");
      const backup = await createBackup();
      const uri = await exportBackup();
      setLatestUri(uri);
      setLastBackup(backup);
      setLocalFiles(await pruneLocalBackups(7));
      showToast("Backup exported successfully", "success");
    } catch (reason) {
      haptics.error();
      setError(reason instanceof Error ? reason.message : "Could not export the backup.");
    } finally {
      setBusy("");
    }
  }

  async function handleImport() {
    try {
      setBusy("import");
      setError("");
      const backup = await pickAndImportBackup();
      if (!backup) return;
      setLastBackup(backup);
      setLocalFiles(await pruneLocalBackups(7));
      const count = Object.values(backup.data).reduce((total, rows) => total + rows.length, 0);
      showToast(`Backup imported (${count} records restored)`, "success");
    } catch (reason) {
      haptics.error();
      setError(reason instanceof Error ? reason.message : "Could not import the backup.");
    } finally {
      setBusy("");
    }
  }

  async function handleLocalBackup() {
    try {
      setBusy("backup");
      setError("");
      const backup = await createBackup();
      const uri = await writeBackupFile(backup);
      setLatestUri(uri);
      setLastBackup(backup);
      setLocalFiles(await pruneLocalBackups(7));
      showToast("Local backup created", "success");
    } catch (reason) {
      haptics.error();
      setError(reason instanceof Error ? reason.message : "Could not create a local backup.");
    } finally {
      setBusy("");
    }
  }

  async function shareLocalBackup(uri: string) {
    try {
      setError("");
      await shareBackup(uri);
    } catch (reason) {
      haptics.error();
      setError(reason instanceof Error ? reason.message : "Could not share this backup.");
    }
  }

  async function confirmDeleteBackup() {
    if (!deleteTarget) return;
    const file = deleteTarget;
    setDeleteTarget(null);
    try {
      await deleteLocalBackup(file.uri);
      setLocalFiles(await listLocalBackups());
      showToast("Backup deleted", "info");
    } catch (reason) {
      showToast(
        reason instanceof Error ? reason.message : "Could not delete the backup.",
        "error",
      );
    }
  }

  async function saveAISettings() {
    try {
      const normalizedUrl = aiBaseUrl.trim().replace(/\/+$/, "") || DEFAULT_AI_CONFIG.baseUrl;
      const urlChanged = normalizedUrl !== savedBaseUrl.replace(/\/+$/, "");

      if (urlChanged && !aiKeyInput.trim() && hasStoredKey) {
        await clearAIApiKey();
        setHasStoredKey(false);
        setAiEnabled(false);
        await setAIConfig({
          enabled: false,
          baseUrl: normalizedUrl,
          model: aiModel.trim() || DEFAULT_AI_CONFIG.model,
        });
        setSavedBaseUrl(normalizedUrl);
        showToast("Provider URL changed — enter an API key for the new provider.", "info");
        return;
      }

      await setAIConfig({
        enabled: aiEnabled,
        baseUrl: normalizedUrl,
        model: aiModel.trim() || DEFAULT_AI_CONFIG.model,
      });
      setSavedBaseUrl(normalizedUrl);
      if (aiKeyInput.trim()) {
        await setAIApiKey(aiKeyInput.trim());
        setHasStoredKey(true);
        setAiKeyInput("");
      }
      showToast("AI settings saved", "success");
    } catch (reason) {
      showToast(
        reason instanceof Error ? reason.message : "Could not save AI settings",
        "error",
      );
    }
  }

  async function handleTestAI() {
    setAiTesting(true);
    try {
      const key = aiKeyInput.trim() || (await getAIApiKey()) || "";
      const { testAIConnection } = await import("@/services/aiProvider");
      const res = await testAIConnection(
        { enabled: true, baseUrl: aiBaseUrl, model: aiModel },
        key,
      );
      showToast(res.message, res.ok ? "success" : "error");
    } finally {
      setAiTesting(false);
    }
  }

  async function handleRemoveAIKey() {
    await clearAIApiKey();
    setAiKeyInput("");
    setHasStoredKey(false);
    setAiEnabled(false);
    await setAIConfig({
      enabled: false,
      baseUrl: aiBaseUrl,
      model: aiModel,
    });
    showToast("API key removed", "info");
  }

  return (
    <>
      <Stack.Screen options={{ title: "Data center", headerShown: false }} />
      <ScreenContainer bottomPadding={56}>
        <ScreenHeader
          eyebrow="SETTINGS & DATA"
          title="Data center"
          subtitle="Privacy preferences, local backups, and import/export."
          right={
            <IconButton
              icon="arrow-back"
              onPress={() => router.back()}
              accessibilityLabel="Back"
            />
          }
        />

        <SectionHeader title="Privacy" />
        <Card style={styles.switchCard}>
          <View style={styles.switchCopy}>
            <Text style={styles.switchTitle}>Hide balances</Text>
            <Text style={styles.switchHint}>
              Mask amounts across the app and widget. Persists across restarts.
            </Text>
          </View>
          <Switch
            value={hidden}
            onValueChange={toggleHidden}
            trackColor={{ false: colors.border, true: colors.accentSoft }}
            thumbColor={hidden ? colors.accent : colors.textMuted}
          />
        </Card>

        <SectionHeader title="Ask Kosh (Optional AI)" />
        <Card style={styles.backupCard}>
          <View style={styles.aiSwitchRow}>
            <View style={styles.switchCopy}>
              <Text style={styles.switchTitle}>Enable external AI</Text>
              <Text style={styles.switchHint}>
                Disabled by default. Only sends your question text to classify intent; your ledger and balances stay on-device.
              </Text>
            </View>
            <Switch
              value={aiEnabled}
              onValueChange={(v) => {
                haptics.selection();
                setAiEnabled(v);
              }}
              trackColor={{ false: colors.border, true: colors.accentSoft }}
              thumbColor={aiEnabled ? colors.accent : colors.textMuted}
            />
          </View>

          <FormInput
            label="Provider Base URL (OpenAI-compatible)"
            value={aiBaseUrl}
            onChangeText={setAiBaseUrl}
            placeholder="https://api.groq.com/openai/v1"
            autoCapitalize="none"
          />
          <FormInput
            label="Model"
            value={aiModel}
            onChangeText={setAiModel}
            placeholder="llama-3.1-8b-instant"
            autoCapitalize="none"
          />
          <FormInput
            label={hasStoredKey ? "API Key (saved in SecureStore)" : "API Key"}
            value={aiKeyInput}
            onChangeText={setAiKeyInput}
            placeholder={hasStoredKey ? "•••••••• (enter to replace)" : "Paste provider API key"}
            secureTextEntry
            autoCapitalize="none"
          />
          <View style={styles.aiBtnRow}>
            <Button
              label="Save AI"
              onPress={() => void saveAISettings()}
              style={styles.aiBtn}
            />
            <Button
              label={aiTesting ? "Testing…" : "Test"}
              variant="secondary"
              onPress={() => void handleTestAI()}
              disabled={aiTesting}
              style={styles.aiBtn}
            />
          </View>
          {hasStoredKey ? (
            <Button
              label="Remove API key"
              variant="danger"
              onPress={() => void handleRemoveAIKey()}
            />
          ) : null}
        </Card>

        {error ? <Text style={styles.error}>{error}</Text> : null}

        <SectionHeader title="Backup & restore" />
        <Card style={styles.backupCard}>
          <Text style={styles.hint}>
            Complete backups include accounts, categories, transactions, goals, allocations, notes,
            and settings.
          </Text>
          <Button
            label={busy === "export" ? "Exporting…" : "Export complete backup"}
            onPress={() => void handleExport()}
            disabled={busy !== ""}
            icon={<Ionicons name="share-outline" size={18} color={colors.white} />}
          />
          <Button
            label={busy === "import" ? "Importing…" : "Import backup"}
            variant="secondary"
            onPress={() => void handleImport()}
            disabled={busy !== ""}
            icon={<Ionicons name="download-outline" size={18} color={colors.text} />}
          />
          <Button
            label={busy === "backup" ? "Creating…" : "Create local backup"}
            variant="secondary"
            onPress={() => void handleLocalBackup()}
            disabled={busy !== ""}
            icon={<Ionicons name="save-outline" size={18} color={colors.text} />}
          />
          {lastBackup ? (
            <Text style={styles.meta}>
              Last backup: {new Date(lastBackup.exportedAt).toLocaleString("en-IN")}
            </Text>
          ) : null}
          <Text style={styles.meta}>
            {localFiles.length} local backup file{localFiles.length === 1 ? "" : "s"} stored on
            device.
          </Text>
          {latestUri ? (
            <Text style={styles.meta}>
              Latest backup is stored privately inside कOSH:. Use Share to save it elsewhere.
            </Text>
          ) : null}
        </Card>

        <SectionHeader title="About" />
        <Card style={styles.aboutCard}>
          <KoshBrand variant="combined" size="md" />
          <Text style={styles.aboutTagline}>Your money. Your control.</Text>
          <Text style={styles.meta}>
            Version 2.0.0 · Local-first SQLite storage · Privacy-focused architecture
          </Text>
        </Card>

        {localFiles.length > 0 ? (
          <>
            <SectionHeader title="Local backup history" />
            <View style={styles.fileList}>
              {localFiles.map((file) => (
                <Card key={file.uri} style={styles.fileCard}>
                  <View style={styles.fileInfo}>
                    <Text style={styles.fileName} numberOfLines={1}>
                      {file.name}
                    </Text>
                    <Text style={styles.meta}>
                      {Math.max(1, Math.round(file.size / 1024))} KB ·{" "}
                      {file.modifiedAt
                        ? new Date(file.modifiedAt * 1000).toLocaleDateString("en-IN")
                        : "Local"}
                    </Text>
                  </View>
                  <View style={styles.fileActions}>
                    <IconButton
                      icon="share-outline"
                      size={16}
                      onPress={() => void shareLocalBackup(file.uri)}
                      accessibilityLabel={`Share ${file.name}`}
                    />
                    <IconButton
                      icon="trash-outline"
                      size={16}
                      color={colors.expense}
                      onPress={() => setDeleteTarget(file)}
                      accessibilityLabel={`Delete ${file.name}`}
                    />
                  </View>
                </Card>
              ))}
            </View>
          </>
        ) : null}
      </ScreenContainer>

      <ConfirmDialog
        visible={deleteTarget !== null}
        title="Delete this backup?"
        message={deleteTarget?.name ?? ""}
        confirmLabel="Delete"
        destructive
        onCancel={() => setDeleteTarget(null)}
        onConfirm={() => void confirmDeleteBackup()}
      />
    </>
  );
}

const styles = StyleSheet.create({
  switchCard: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: spacing.md,
  },
  switchCopy: { flex: 1 },
  switchTitle: { ...typography.bodyStrong, color: colors.text },
  switchHint: { ...typography.caption, color: colors.textMuted, marginTop: 2 },
  error: { ...typography.caption, color: colors.expense },
  backupCard: { gap: spacing.md },
  hint: { ...typography.caption, color: colors.textMuted, lineHeight: 18 },
  meta: { ...typography.caption, color: colors.textMuted, fontSize: 11 },
  fileList: { gap: spacing.sm },
  fileCard: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: spacing.md,
    borderRadius: radii.md,
  },
  fileInfo: { flex: 1, minWidth: 0, gap: 2 },
  fileName: { ...typography.bodyStrong, color: colors.text },
  fileActions: { flexDirection: "row", gap: spacing.sm },
  aiSwitchRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: spacing.md,
  },
  aiBtnRow: { flexDirection: "row", gap: spacing.sm },
  aiBtn: { flex: 1 },
  aboutCard: { gap: spacing.xs },
  aboutTagline: { ...typography.caption, color: colors.text, marginTop: spacing.xs },
});
