'use client';

import { useMemo, useState } from 'react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import {
  adminActivateAccessCard,
  adminCreateAccessCard,
  adminListAccessCards,
  adminListAccessCardScans,
  adminReplaceAccessCard,
  adminUpdateAccessCardStatus,
  validateAccessCard,
  type AccessCard,
  type AccessCardCreateResponse,
  type AccessCardScanLog,
  type CardStatus,
  type CardValidationResult,
  type ScanChannel,
} from '@/lib/access-card-api';

const cardStatuses: CardStatus[] = ['unregistered', 'active', 'blocked', 'disabled', 'lost'];

export default function AccessCardsAdminPage() {
  const [adminToken, setAdminToken] = useState('');
  const [reviewedBy, setReviewedBy] = useState('Card Admin');
  const [adminNote, setAdminNote] = useState('');
  const [registrationId, setRegistrationId] = useState('');
  const [replaceReason, setReplaceReason] = useState('Card replacement requested by student');

  const [includeQrCode, setIncludeQrCode] = useState(true);
  const [statusFilter, setStatusFilter] = useState<CardStatus | ''>('');

  const [cards, setCards] = useState<AccessCard[]>([]);
  const [selectedCardScans, setSelectedCardScans] = useState<AccessCardScanLog[]>([]);
  const [selectedCardId, setSelectedCardId] = useState<string | null>(null);
  const [lastIssuedCard, setLastIssuedCard] = useState<AccessCardCreateResponse | null>(null);

  const [scanPayloadInput, setScanPayloadInput] = useState('');
  const [scanChannel, setScanChannel] = useState<ScanChannel>('manual');
  const [scannerRef, setScannerRef] = useState('Front Gate Scanner');
  const [scanResult, setScanResult] = useState<CardValidationResult | null>(null);

  const [isBusy, setIsBusy] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');

  const activeCount = useMemo(
    () => cards.filter((item) => item.status === 'active').length,
    [cards]
  );

  const requireAdminToken = () => {
    if (!adminToken.trim()) {
      setError('Admin token is required.');
      return false;
    }
    return true;
  };

  const loadCards = async () => {
    if (!requireAdminToken()) {
      return;
    }

    setError('');
    setMessage('');
    setIsBusy(true);

    try {
      const records = await adminListAccessCards({
        token: adminToken.trim(),
        status: statusFilter || undefined,
      });
      setCards(records);
      setMessage('Access cards loaded.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load cards');
    } finally {
      setIsBusy(false);
    }
  };

  const issueCard = async () => {
    if (!requireAdminToken()) {
      return;
    }

    setError('');
    setMessage('');
    setIsBusy(true);

    try {
      const issued = await adminCreateAccessCard({
        token: adminToken.trim(),
        includeQrCode,
        note: adminNote || undefined,
      });

      setLastIssuedCard(issued);
      setMessage('New access card issued successfully.');
      await loadCards();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to issue card');
    } finally {
      setIsBusy(false);
    }
  };

  const activateCard = async (cardId: string) => {
    if (!requireAdminToken()) {
      return;
    }

    setError('');
    setMessage('');
    setIsBusy(true);

    try {
      await adminActivateAccessCard({
        token: adminToken.trim(),
        cardId,
        reviewedBy: reviewedBy.trim() || 'Card Admin',
        registrationId: registrationId.trim() || undefined,
        note: adminNote.trim() || undefined,
      });
      setMessage(`Card ${cardId} activated.`);
      await loadCards();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to activate card');
    } finally {
      setIsBusy(false);
    }
  };

  const changeStatus = async (cardId: string, status: CardStatus) => {
    if (!requireAdminToken()) {
      return;
    }

    setError('');
    setMessage('');
    setIsBusy(true);

    try {
      await adminUpdateAccessCardStatus({
        token: adminToken.trim(),
        cardId,
        status,
        reviewedBy: reviewedBy.trim() || 'Card Admin',
        note: adminNote.trim() || undefined,
      });
      setMessage(`Card ${cardId} moved to ${status}.`);
      await loadCards();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update card status');
    } finally {
      setIsBusy(false);
    }
  };

  const replaceCard = async (cardId: string) => {
    if (!requireAdminToken()) {
      return;
    }

    if (replaceReason.trim().length < 5) {
      setError('Replacement reason must be at least 5 characters.');
      return;
    }

    setError('');
    setMessage('');
    setIsBusy(true);

    try {
      const replacement = await adminReplaceAccessCard({
        token: adminToken.trim(),
        cardId,
        reviewedBy: reviewedBy.trim() || 'Card Admin',
        includeQrCode,
        reason: replaceReason.trim(),
      });

      setLastIssuedCard(replacement);
      setMessage(`Card ${cardId} replaced. New card: ${replacement.card.card_id}`);
      await loadCards();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to replace card');
    } finally {
      setIsBusy(false);
    }
  };

  const loadScans = async (cardId: string) => {
    if (!requireAdminToken()) {
      return;
    }

    setError('');
    setMessage('');
    setIsBusy(true);

    try {
      const scans = await adminListAccessCardScans({
        token: adminToken.trim(),
        cardId,
        limit: 100,
      });
      setSelectedCardId(cardId);
      setSelectedCardScans(scans);
      setMessage(`Loaded ${scans.length} scan logs for ${cardId}.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load scan history');
    } finally {
      setIsBusy(false);
    }
  };

  const validateScanPayload = async () => {
    if (!scanPayloadInput.trim()) {
      setError('Enter a scanned payload first.');
      return;
    }

    setError('');
    setMessage('');
    setIsBusy(true);

    try {
      const result = await validateAccessCard({
        payload: scanPayloadInput.trim(),
        scanChannel,
        scannerRef: scannerRef.trim() || undefined,
      });
      setScanResult(result);
      setMessage('Validation request processed and logged.');
      await loadCards();
      if (result.card_id) {
        await loadScans(result.card_id);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to validate scanned payload');
    } finally {
      setIsBusy(false);
    }
  };

  return (
    <div className="mx-auto max-w-7xl space-y-6 px-4 py-8 sm:px-6 lg:px-8">
      <div className="space-y-2">
        <h1 className="font-display text-3xl font-bold">Access Card Management</h1>
        <p className="text-sm text-muted-foreground">
          Manage PDF417/QR access cards with backend validation, activation flow, scan logging, lost/blocked control, and replacement tracking.
        </p>
      </div>

      {error ? (
        <div className="rounded-lg border border-destructive/30 bg-destructive/10 px-4 py-3 text-sm text-destructive">
          {error}
        </div>
      ) : null}

      {message ? (
        <div className="rounded-lg border border-emerald-300 bg-emerald-50 px-4 py-3 text-sm text-emerald-700">
          {message}
        </div>
      ) : null}

      <Card>
        <CardHeader>
          <CardTitle>Admin Controls</CardTitle>
          <CardDescription>Issue and control cards without exposing customer names on card payload.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          <Input placeholder="Admin token" value={adminToken} onChange={(e) => setAdminToken(e.target.value)} />
          <Input placeholder="Reviewed by" value={reviewedBy} onChange={(e) => setReviewedBy(e.target.value)} />
          <Input
            placeholder="Registration ID to bind on activation (optional)"
            value={registrationId}
            onChange={(e) => setRegistrationId(e.target.value)}
          />
          <Textarea placeholder="Admin note" value={adminNote} onChange={(e) => setAdminNote(e.target.value)} />
          <Input
            placeholder="Replacement reason"
            value={replaceReason}
            onChange={(e) => setReplaceReason(e.target.value)}
          />
          <label className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={includeQrCode}
              onChange={(e) => setIncludeQrCode(e.target.checked)}
            />
            Include optional QR code
          </label>

          <div className="flex flex-wrap gap-2">
            <Button type="button" onClick={issueCard} disabled={isBusy}>Issue New Card</Button>
            <Button type="button" variant="outline" onClick={loadCards} disabled={isBusy}>Refresh Cards</Button>
          </div>
        </CardContent>
      </Card>

      {lastIssuedCard ? (
        <Card>
          <CardHeader>
            <CardTitle>Latest Issued Card</CardTitle>
            <CardDescription>
              Print payload barcodes. Keep internal verification code private to authorized scanning infrastructure.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-3 text-sm">
            <div className="flex flex-wrap gap-2">
              <Badge>Card ID: {lastIssuedCard.card.card_id}</Badge>
              <Badge variant="outline">Token: {lastIssuedCard.card.token}</Badge>
              <Badge variant="outline">Status: {lastIssuedCard.card.status}</Badge>
            </div>
            <p><strong>PDF417 payload:</strong> {lastIssuedCard.pdf417_payload}</p>
            <p><strong>QR payload:</strong> {lastIssuedCard.qr_payload || 'Not included'}</p>
            <p><strong>Internal verification code:</strong> {lastIssuedCard.internal_verification_code}</p>
            <div className="grid gap-4 md:grid-cols-2">
              <div className="space-y-2">
                <p className="text-xs uppercase tracking-wider text-muted-foreground">PDF417</p>
                {lastIssuedCard.pdf417_image_data_url ? (
                  <img src={lastIssuedCard.pdf417_image_data_url} alt="PDF417 barcode" className="rounded border bg-white p-2" />
                ) : (
                  <p className="text-muted-foreground">Install `pdf417gen` + `pillow` in backend env to render image preview.</p>
                )}
              </div>
              <div className="space-y-2">
                <p className="text-xs uppercase tracking-wider text-muted-foreground">QR</p>
                {lastIssuedCard.qr_image_data_url ? (
                  <img src={lastIssuedCard.qr_image_data_url} alt="QR code" className="rounded border bg-white p-2" />
                ) : (
                  <p className="text-muted-foreground">QR preview unavailable (or QR not requested).</p>
                )}
              </div>
            </div>
          </CardContent>
        </Card>
      ) : null}

      <Card>
        <CardHeader>
          <CardTitle>Card Inventory</CardTitle>
          <CardDescription>Activation, status controls, replacement, and scan-history access.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as CardStatus | '')}
            className="border-input bg-background w-full rounded-md border px-3 py-2 text-sm"
          >
            <option value="">All statuses</option>
            {cardStatuses.map((status) => (
              <option key={status} value={status}>{status}</option>
            ))}
          </select>

          <p className="text-sm text-muted-foreground">Active cards: <span className="font-semibold text-foreground">{activeCount}</span></p>

          <div className="space-y-3">
            {cards.length === 0 ? (
              <p className="text-sm text-muted-foreground">No cards loaded.</p>
            ) : (
              cards.map((card) => (
                <div key={card.id} className="rounded-xl border p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <p className="font-semibold">{card.card_id}</p>
                      <p className="text-xs text-muted-foreground">Token: {card.token}</p>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <Badge>{card.status}</Badge>
                      <Badge variant="outline">QR: {card.has_qr_code ? 'yes' : 'no'}</Badge>
                      <Badge variant="outline">Last scan: {card.last_scanned_at ? new Date(card.last_scanned_at).toLocaleString() : 'never'}</Badge>
                    </div>
                  </div>

                  <div className="mt-3 flex flex-wrap gap-2">
                    <Button size="sm" type="button" onClick={() => activateCard(card.card_id)} disabled={isBusy}>Activate</Button>
                    <Button size="sm" type="button" variant="outline" onClick={() => changeStatus(card.card_id, 'blocked')} disabled={isBusy}>Block</Button>
                    <Button size="sm" type="button" variant="outline" onClick={() => changeStatus(card.card_id, 'disabled')} disabled={isBusy}>Disable</Button>
                    <Button size="sm" type="button" variant="outline" onClick={() => changeStatus(card.card_id, 'lost')} disabled={isBusy}>Mark Lost</Button>
                    <Button size="sm" type="button" variant="outline" onClick={() => changeStatus(card.card_id, 'unregistered')} disabled={isBusy}>Unregister</Button>
                    <Button size="sm" type="button" variant="outline" onClick={() => replaceCard(card.card_id)} disabled={isBusy}>Replace</Button>
                    <Button size="sm" type="button" variant="ghost" onClick={() => loadScans(card.card_id)} disabled={isBusy}>View Scans</Button>
                  </div>
                </div>
              ))
            )}
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Backend Validation Tester</CardTitle>
          <CardDescription>Submit scanned payload for backend-controlled validation and log entry creation.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          <Textarea
            placeholder="Paste scanned payload (e.g., DBGCARD1|CARD|TOKEN|CODE)"
            value={scanPayloadInput}
            onChange={(e) => setScanPayloadInput(e.target.value)}
          />
          <Input placeholder="Scanner reference" value={scannerRef} onChange={(e) => setScannerRef(e.target.value)} />
          <select
            value={scanChannel}
            onChange={(e) => setScanChannel(e.target.value as ScanChannel)}
            className="border-input bg-background w-full rounded-md border px-3 py-2 text-sm"
          >
            <option value="manual">manual</option>
            <option value="pdf417">pdf417</option>
            <option value="qr">qr</option>
          </select>
          <Button type="button" onClick={validateScanPayload} disabled={isBusy}>Validate Scan</Button>

          {scanResult ? (
            <div className="rounded-lg border p-3 text-sm">
              <p><strong>Result:</strong> {scanResult.is_valid ? 'VALID' : 'INVALID'}</p>
              <p><strong>Message:</strong> {scanResult.message}</p>
              <p><strong>Card ID:</strong> {scanResult.card_id || '-'}</p>
              <p><strong>Status:</strong> {scanResult.status || '-'}</p>
              <p><strong>Last scanned:</strong> {scanResult.last_scanned_at ? new Date(scanResult.last_scanned_at).toLocaleString() : '-'}</p>
            </div>
          ) : null}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Scan History</CardTitle>
          <CardDescription>
            {selectedCardId ? `Showing recent scans for ${selectedCardId}` : 'Choose a card and click View Scans.'}
          </CardDescription>
        </CardHeader>
        <CardContent>
          {selectedCardScans.length === 0 ? (
            <p className="text-sm text-muted-foreground">No scan logs loaded.</p>
          ) : (
            <div className="space-y-2">
              {selectedCardScans.map((item) => (
                <div key={item.id} className="rounded-lg border p-3 text-sm">
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge variant={item.is_valid ? 'secondary' : 'destructive'}>{item.is_valid ? 'valid' : 'invalid'}</Badge>
                    <Badge variant="outline">{item.scan_channel}</Badge>
                    <Badge variant="outline">{item.card_status_at_scan || 'unknown'}</Badge>
                  </div>
                  <p className="mt-2">{item.message}</p>
                  <p className="text-xs text-muted-foreground mt-1">
                    {new Date(item.created_at).toLocaleString()} · scanner: {item.scanner_ref || 'n/a'}
                  </p>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
