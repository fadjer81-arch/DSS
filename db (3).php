<?php
// Connexion MySQL pour XAMPP / phpMyAdmin
const DB_HOST = 'localhost';
const DB_PORT = 3306;
const DB_NAME = 'dss_specialization';
const DB_USER = 'root';
const DB_PASS = 'paswoord'; // Mot de passe vide selon la configuration phpMyAdmin

header('Content-Type: application/json; charset=utf-8');

function respond($data, int $code = 200): void {
    http_response_code($code);
    echo json_encode($data, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    exit;
}

function fail(string $message, int $code = 400): void {
    respond(['ok' => false, 'error' => $message], $code);
}

try {
    $pdo = new PDO(
        'mysql:host=' . DB_HOST . ';port=' . DB_PORT . ';dbname=' . DB_NAME . ';charset=utf8mb4',
        DB_USER,
        DB_PASS,
        [
            PDO::ATTR_ERRMODE            => PDO::ERRMODE_EXCEPTION,
            PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
        ]
    );
} catch (PDOException $e) {
    fail('Connexion impossible : ' . $e->getMessage(), 500);
}
