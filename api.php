<?php
require __DIR__ . '/db.php';

// Tables autorisées et leurs champs modifiables
const TABLES = [
    'students'        => ['first_name', 'last_name', 'email', 'general_average'],
    'specializations' => ['code', 'name'],
    'criteria'        => ['name', 'type', 'weight'],
];

$action = $_GET['action'] ?? '';
$table  = $_GET['table'] ?? '';
$in     = json_decode(file_get_contents('php://input'), true);
if (!is_array($in)) $in = $_POST;

function checkTable(string $t): array {
    if (!isset(TABLES[$t])) fail('Table inconnue.', 404);
    return TABLES[$t];
}

try {
    switch ($action) {

        // ---------- CRUD : students / specializations / criteria ----------
        case 'list':
            checkTable($table);
            respond(['ok' => true, 'data' => $pdo->query("SELECT * FROM $table ORDER BY id")->fetchAll()]);

        case 'add':
            $fields = checkTable($table);
            $cols = []; $vals = [];
            foreach ($fields as $f) {
                if (isset($in[$f]) && $in[$f] !== '') { $cols[] = $f; $vals[] = $in[$f]; }
            }
            if (count($cols) < count($fields) - ($table === 'criteria' ? 1 : 0)) {
                fail('Champs manquants.', 422);
            }
            $sql = "INSERT INTO $table (" . implode(',', $cols) . ") VALUES (" .
                   implode(',', array_fill(0, count($cols), '?')) . ")";
            $pdo->prepare($sql)->execute($vals);
            respond(['ok' => true, 'id' => (int)$pdo->lastInsertId()], 201);

        case 'update':
            $fields = checkTable($table);
            $id = (int)($in['id'] ?? 0);
            if (!$id) fail('id manquant.', 422);
            $sets = []; $vals = [];
            foreach ($fields as $f) {
                if (isset($in[$f])) { $sets[] = "$f = ?"; $vals[] = $in[$f]; }
            }
            if (!$sets) fail('Rien à modifier.', 422);
            $vals[] = $id;
            $pdo->prepare("UPDATE $table SET " . implode(',', $sets) . " WHERE id = ?")->execute($vals);
            respond(['ok' => true]);

        case 'delete':
            checkTable($table);
            $id = (int)($in['id'] ?? $_GET['id'] ?? 0);
            if (!$id) fail('id manquant.', 422);
            $pdo->prepare("DELETE FROM $table WHERE id = ?")->execute([$id]);
            respond(['ok' => true]);

        // ---------- Évaluations ----------
        case 'get_evaluations':
            $sid = (int)($_GET['student_id'] ?? 0);
            $st = $pdo->prepare('SELECT specialization_id, criterion_id, score FROM evaluations WHERE student_id = ?');
            $st->execute([$sid]);
            respond(['ok' => true, 'data' => $st->fetchAll()]);

        case 'save_evaluations':
            // Corps : { "student_id": 1, "scores": [ {specialization_id, criterion_id, score}, ... ] }
            $sid = (int)($in['student_id'] ?? 0);
            $scores = $in['scores'] ?? [];
            if (!$sid || !is_array($scores) || !$scores) fail('Données invalides.', 422);
            $pdo->beginTransaction();
            $st = $pdo->prepare(
                'INSERT INTO evaluations (student_id, specialization_id, criterion_id, score)
                 VALUES (?,?,?,?) ON DUPLICATE KEY UPDATE score = VALUES(score)'
            );
            foreach ($scores as $s) {
                $v = (int)($s['score'] ?? 0);
                if ($v < 1 || $v > 10) { $pdo->rollBack(); fail('Chaque note doit être entre 1 et 10.', 422); }
                $st->execute([$sid, (int)$s['specialization_id'], (int)$s['criterion_id'], $v]);
            }
            $pdo->commit();
            respond(['ok' => true]);

        case 'delete_evaluations':
            $sid = (int)($in['student_id'] ?? 0);
            if (!$sid) fail('student_id manquant.', 422);
            $pdo->prepare('DELETE FROM evaluations WHERE student_id = ?')->execute([$sid]);
            $pdo->prepare('DELETE FROM results WHERE student_id = ?')->execute([$sid]);
            respond(['ok' => true]);

        // ---------- Weighted Sum Model ----------
        case 'calculate':
            $sid = (int)($_GET['student_id'] ?? $in['student_id'] ?? 0);
            respond(calculate($pdo, $sid));

        default:
            fail('Action inconnue.', 404);
    }
} catch (PDOException $e) {
    if ($pdo->inTransaction()) $pdo->rollBack();
    $msg = $e->getCode() === '23000' ? 'Valeur déjà existante ou donnée liée (contrainte).' : $e->getMessage();
    fail($msg, 409);
}

/**
 * Weighted Sum Model
 *  - maximiser : (x - 1) / 9      - minimiser : (10 - x) / 9   (x entre 1 et 10)
 *  - score total = somme(poids * valeur normalisée)
 *  - rang : même score => même rang (égalité signalée)
 */
function calculate(PDO $pdo, int $sid): array {
    $st = $pdo->prepare('SELECT * FROM students WHERE id = ?');
    $st->execute([$sid]);
    $student = $st->fetch();
    if (!$student) fail('Étudiant introuvable.', 404);

    $crit  = $pdo->query('SELECT * FROM criteria ORDER BY id')->fetchAll();
    $specs = $pdo->query('SELECT * FROM specializations ORDER BY id')->fetchAll();
    if (!$crit || !$specs) fail('Aucun critère ou aucune spécialisation.', 422);

    $st = $pdo->prepare('SELECT specialization_id, criterion_id, score FROM evaluations WHERE student_id = ?');
    $st->execute([$sid]);
    $ev = [];
    foreach ($st as $r) $ev[$r['specialization_id']][$r['criterion_id']] = (int)$r['score'];

    $missing = 0; $rows = [];
    foreach ($specs as $s) {
        $total = 0.0; $detail = [];
        foreach ($crit as $c) {
            $x = $ev[$s['id']][$c['id']] ?? null;
            if ($x === null) { $missing++; continue; }
            $norm = $c['type'] === 'minimize' ? (10 - $x) / 9 : ($x - 1) / 9;
            $w = (float)$c['weight'];
            $total += $w * $norm;
            $detail[] = ['criterion' => $c['name'], 'score' => $x,
                         'normalized' => round($norm, 4), 'weighted' => round($w * $norm, 4)];
        }
        $rows[] = ['specialization_id' => (int)$s['id'], 'code' => $s['code'], 'name' => $s['name'],
                   'total_score' => round($total, 4), 'details' => $detail];
    }
    if ($missing) fail("Évaluations incomplètes : $missing note(s) manquante(s).", 422);

    // Tri décroissant puis rangs avec égalités
    usort($rows, fn($a, $b) => [$b['total_score'], $a['specialization_id']] <=> [$a['total_score'], $b['specialization_id']]);
    $count = array_count_values(array_map(fn($r) => (string)$r['total_score'], $rows));
    foreach ($rows as $i => &$r) {
        $r['rank'] = ($i > 0 && $r['total_score'] === $rows[$i - 1]['total_score']) ? $rows[$i - 1]['rank'] : $i + 1;
        $r['is_tie'] = $count[(string)$r['total_score']] > 1;
    }
    unset($r);

    // Sauvegarde dans results
    $pdo->beginTransaction();
    $pdo->prepare('DELETE FROM results WHERE student_id = ?')->execute([$sid]);
    $ins = $pdo->prepare('INSERT INTO results (student_id, specialization_id, total_score, rank_position, is_tie) VALUES (?,?,?,?,?)');
    foreach ($rows as $r) $ins->execute([$sid, $r['specialization_id'], $r['total_score'], $r['rank'], (int)$r['is_tie']]);
    $pdo->commit();

    $top = array_values(array_filter($rows, fn($r) => $r['rank'] === 1));
    $wsum = array_sum(array_map(fn($c) => (float)$c['weight'], $crit));

    return [
        'ok'             => true,
        'student'        => $student,
        'ranking'        => $rows,
        'recommendation' => $top,
        'tie_at_top'     => count($top) > 1,
        'weights_sum'    => round($wsum, 2),
        'warning'        => abs($wsum - 1) > 0.001 ? 'La somme des poids est différente de 1.' : null,
    ];
}
