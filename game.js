// Game canvas and context
const canvas = document.getElementById('gameCanvas');
const ctx = canvas.getContext('2d');

// Game state
let gameRunning = false;
let gamePaused = false;
let debugMode = false; // Add debug mode
let level = 1;
let bossActive = false;
let boss = null;

// Game objects
let player1, player2;
let enemies = [];
let bullets = [];
let enemyBullets = [];
let explosions = [];
let powerUps = [];

// Game settings
const GAME_WIDTH = 800;
const GAME_HEIGHT = 600;
const PLAYER_SPEED = 5;
const BULLET_SPEED = 8;
const ENEMY_BULLET_SPEED = 2;
const MAX_ENEMY_BULLETS = 8; // Cap concurrent enemy bullets
const ENEMY_FIRE_CHANCE = 0.004; // Lower base fire chance
const ENEMY_SPEED = 1;
const ENEMY_DROP_SPEED = 20;

// Input handling
const keys = {};

// Player class
class Player {
    constructor(x, y, color, controls, id) {
        this.x = x;
        this.y = y;
        this.width = 40;
        this.height = 30;
        this.color = color;
        this.controls = controls;
        this.id = id;
        this.lives = 3;
        this.score = 0;
        this.shootCooldown = 0;
        this.powerUp = null;
        this.powerUpTimer = 0;
    }

    update() {
        // Movement
        if (keys[this.controls.left] && this.x > 0) {
            this.x -= PLAYER_SPEED;
        }
        if (keys[this.controls.right] && this.x < GAME_WIDTH - this.width) {
            this.x += PLAYER_SPEED;
        }

        // Shooting
        if (this.shootCooldown > 0) {
            this.shootCooldown--;
        }

        // Power-up timer
        if (this.powerUpTimer > 0) {
            this.powerUpTimer--;
            if (this.powerUpTimer === 0) {
                this.powerUp = null;
            }
        }
    }

    shoot() {
        if (this.shootCooldown === 0) {
            const bulletSpeed = this.powerUp === 'rapid' ? BULLET_SPEED * 1.5 : BULLET_SPEED;
            const bulletSize = this.powerUp === 'wide' ? 4 : 4;

            const centerX = this.x + this.width / 2 - bulletSize / 2;

            // Always fire a straight bullet
            bullets.push(new Bullet(
                centerX,
                this.y,
                bulletSize,
                bulletSpeed,
                this.color,
                -1,
                this.id
            ));

            // If wide, also fire two angled bullets (~70 degrees from horizontal => tan(theta) ~ 2.75)
            if (this.powerUp === 'wide') {
                const angleDeg = 70; // from horizontal
                const angleRad = angleDeg * Math.PI / 180;
                const vx = Math.cos(angleRad) * bulletSpeed;
                const vy = Math.sin(angleRad) * bulletSpeed;
                // Upwards, so vy negative
                bullets.push(new Bullet(
                    centerX,
                    this.y,
                    bulletSize,
                    bulletSpeed,
                    this.color,
                    -1,
                    this.id,
                    -vx,
                    -vy
                ));
                bullets.push(new Bullet(
                    centerX,
                    this.y,
                    bulletSize,
                    bulletSpeed,
                    this.color,
                    -1,
                    this.id,
                    vx,
                    -vy
                ));
            }
            
            this.shootCooldown = this.powerUp === 'rapid' ? 5 : 15;
        }
    }

    draw() {
        // Draw player ship
        ctx.fillStyle = this.color;
        ctx.fillRect(this.x, this.y, this.width, this.height);
        
        // Draw power-up indicator
        if (this.powerUp) {
            ctx.fillStyle = '#ffff00';
            ctx.fillRect(this.x - 2, this.y - 2, this.width + 4, this.height + 4);
        }
        
        // Draw lives indicator
        for (let i = 0; i < this.lives; i++) {
            ctx.fillStyle = this.color;
            ctx.fillRect(this.x + i * 15, this.y - 15, 10, 8);
        }
    }

    takeDamage() {
        this.lives--;
        if (this.lives <= 0) {
            return false; // Player dead
        }
        return true; // Player still alive
    }
}

// Bullet class
class Bullet {
    constructor(x, y, size, speed, color, direction = -1, ownerId = null, velocityX = null, velocityY = null) {
        this.x = x;
        this.y = y;
        this.size = size;
        this.speed = speed;
        this.color = color;
        this.direction = direction; // -1 for up, 1 for down
        this.ownerId = ownerId; // 1 or 2 for player id
        this.velocityX = velocityX;
        this.velocityY = velocityY;
    }

    update() {
        if (this.velocityX !== null && this.velocityY !== null) {
            this.x += this.velocityX;
            this.y += this.velocityY;
        } else {
            this.y += this.speed * this.direction;
        }
    }

    draw() {
        ctx.fillStyle = this.color;
        ctx.fillRect(this.x, this.y, this.size, this.size * 2);
    }
    
    get width() {
        return this.size;
    }
    
    get height() {
        return this.size * 2;
    }

    isOffScreen() {
        return (
            this.y < -20 || this.y > GAME_HEIGHT + 20 ||
            this.x < -20 || this.x > GAME_WIDTH + 20
        );
    }
}

// Enemy class
class Enemy {
    constructor(x, y, type, row = 0, col = 0) {
        this.x = x;
        this.y = y;
        this.width = 30;
        this.height = 20;
        this.type = type;
        this.direction = 1;
        this.shootCooldown = Math.random() * 100;
        this.color = type === 'boss' ? '#ff0000' : type === 'fast' ? '#ff8800' : '#00ff00';
        this.points = type === 'boss' ? 100 : type === 'fast' ? 50 : 25;
        this.row = row;
        this.col = col;
    }

    update() {
        this.x += ENEMY_SPEED * this.direction;
        
        // Shooting
        if (this.shootCooldown > 0) {
            this.shootCooldown--;
        } else {
            // Only front-line enemies in their column can shoot
            const hasEnemyBelow = enemies.some(e => e.col === this.col && e.y > this.y);
            if (!hasEnemyBelow && Math.random() < ENEMY_FIRE_CHANCE && enemyBullets.length < MAX_ENEMY_BULLETS) {
                this.shoot();
                this.shootCooldown = Math.random() * 240 + 120; // slower fire cadence
            }
        }
    }

    shoot() {
        if (enemyBullets.length >= MAX_ENEMY_BULLETS) return;
        enemyBullets.push(new Bullet(
            this.x + this.width / 2 - 2,
            this.y + this.height,
            4,
            ENEMY_BULLET_SPEED,
            '#ff0000',
            1 // Direction 1 for down
        ));
    }

    draw() {
        ctx.fillStyle = this.color;
        ctx.fillRect(this.x, this.y, this.width, this.height);
        
        // Draw enemy details
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(this.x + 5, this.y + 5, 5, 5);
        ctx.fillRect(this.x + 20, this.y + 5, 5, 5);
    }

    shouldDrop() {
        return (this.x <= 0 && this.direction === -1) || 
               (this.x + this.width >= GAME_WIDTH && this.direction === 1);
    }

    drop() {
        this.y += ENEMY_DROP_SPEED;
        this.direction *= -1;
    }
}

// Explosion class
class Explosion {
    constructor(x, y) {
        this.x = x;
        this.y = y;
        this.particles = [];
        this.life = 30;
        
        // Create particles
        for (let i = 0; i < 10; i++) {
            this.particles.push({
                x: x + Math.random() * 20 - 10,
                y: y + Math.random() * 20 - 10,
                vx: (Math.random() - 0.5) * 10,
                vy: (Math.random() - 0.5) * 10,
                color: `hsl(${Math.random() * 60}, 100%, 50%)`
            });
        }
    }

    update() {
        this.life--;
        this.particles.forEach(particle => {
            particle.x += particle.vx;
            particle.y += particle.vy;
            particle.vx *= 0.95;
            particle.vy *= 0.95;
        });
    }

    draw() {
        this.particles.forEach(particle => {
            ctx.fillStyle = particle.color;
            ctx.fillRect(particle.x, particle.y, 3, 3);
        });
    }

    isDead() {
        return this.life <= 0;
    }
}

// Power-up class
class PowerUp {
    constructor(x, y, type) {
        this.x = x;
        this.y = y;
        this.width = 20;
        this.height = 20;
        this.type = type;
        this.speed = 2;
        this.color = type === 'rapid' ? '#00ffff' : '#ffff00';
    }

    update() {
        this.y += this.speed;
    }

    draw() {
        ctx.fillStyle = this.color;
        ctx.fillRect(this.x, this.y, this.width, this.height);
        
        // Draw power-up symbol
        ctx.fillStyle = '#ffffff';
        ctx.font = '12px Arial';
        ctx.fillText(this.type === 'rapid' ? 'R' : 'W', this.x + 5, this.y + 15);
    }

    isOffScreen() {
        return this.y > GAME_HEIGHT;
    }
}

// Collision detection
function checkCollision(rect1, rect2) {
    return rect1.x < rect2.x + rect2.width &&
           rect1.x + rect1.width > rect2.x &&
           rect1.y < rect2.y + rect2.height &&
           rect1.y + rect1.height > rect2.y;
}

// Initialize game
function initGame() {
    // Create players
    player1 = new Player(50, GAME_HEIGHT - 50, '#00ff00', {
        left: 'KeyA',
        right: 'KeyD',
        shoot: 'Space'
    }, 1);
    
    player2 = new Player(GAME_WIDTH - 90, GAME_HEIGHT - 50, '#0080ff', {
        left: 'ArrowLeft',
        right: 'ArrowRight',
        shoot: 'Enter'
    }, 2);
    
    // Create enemies
    createEnemies();
    
    // Reset arrays
    bullets = [];
    enemyBullets = [];
    explosions = [];
    powerUps = [];
}

// Create enemy formation
function createEnemies() {
    enemies = [];
    const rows = 4;
    const cols = 8;
    const startX = 50;
    const startY = 50;
    const spacingX = 80;
    const spacingY = 50;
    
    for (let row = 0; row < rows; row++) {
        for (let col = 0; col < cols; col++) {
            let type = 'normal';
            if (row === 0) type = 'boss';
            else if (row === 1) type = 'fast';
            
            enemies.push(new Enemy(
                startX + col * spacingX,
                startY + row * spacingY,
                type,
                row,
                col
            ));
        }
    }
}

// Boss entity
class Boss {
    constructor(level) {
        this.width = 120;
        this.height = 60;
        this.x = (GAME_WIDTH - this.width) / 2;
        this.y = 60;
        this.maxHealth = 20 + (level - 1) * 10;
        this.health = this.maxHealth;
        this.color = '#ff44aa';
        this.phaseTimer = 0;
        this.direction = 1;
    }

    update() {
        // Unpredictable movement: sway and occasional dashes
        this.phaseTimer++;
        if (this.phaseTimer % 240 === 0) {
            this.direction *= -1;
        }
        const sway = Math.sin(this.phaseTimer / 30) * 2;
        this.x += this.direction * 1.5 + sway;
        if (this.x <= 20 || this.x + this.width >= GAME_WIDTH - 20) {
            this.direction *= -1;
        }

        // Attacks: spread, aimed, and burst
        if (this.phaseTimer % 50 === 0) {
            this.fireSpread();
        }
        if (this.phaseTimer % 90 === 0) {
            this.fireAimed();
        }
        if (this.phaseTimer % 160 === 0) {
            this.fireBurst();
        }
    }

    fireSpread() {
        const num = 7;
        for (let i = 0; i < num; i++) {
            const t = (i / (num - 1)) * Math.PI - Math.PI / 2; // -90 to +90 degrees
            const vx = Math.cos(t) * 3;
            const vy = Math.sin(t) * 3 + 1.5; // ensure downward
            enemyBullets.push(new Bullet(this.x + this.width / 2, this.y + this.height, 4, 0, '#ff4444', 1, null, vx, vy));
        }
    }

    fireAimed() {
        const targets = [player1, player2].filter(p => p.lives > 0);
        if (targets.length === 0) return;
        const target = targets[Math.floor(Math.random() * targets.length)];
        const dx = (target.x + target.width / 2) - (this.x + this.width / 2);
        const dy = (target.y) - (this.y + this.height);
        const len = Math.hypot(dx, dy) || 1;
        const speed = 3;
        const vx = (dx / len) * speed;
        const vy = (dy / len) * speed;
        enemyBullets.push(new Bullet(this.x + this.width / 2, this.y + this.height, 5, 0, '#ffaa00', 1, null, vx, vy));
    }

    fireBurst() {
        for (let i = -2; i <= 2; i++) {
            enemyBullets.push(new Bullet(this.x + this.width / 2 + i * 8, this.y + this.height, 4, 2, '#ff00ff', 1));
        }
    }

    draw() {
        ctx.fillStyle = this.color;
        ctx.fillRect(this.x, this.y, this.width, this.height);
        // Health bar
        const barWidth = this.width;
        const hpRatio = Math.max(0, this.health / this.maxHealth);
        ctx.fillStyle = '#222';
        ctx.fillRect(this.x, this.y - 12, barWidth, 8);
        ctx.fillStyle = '#0f0';
        ctx.fillRect(this.x, this.y - 12, barWidth * hpRatio, 8);
    }
}

// Game loop
function gameLoop() {
    if (!gameRunning || gamePaused) return;
    
    // Clear canvas
    ctx.fillStyle = '#000000';
    ctx.fillRect(0, 0, GAME_WIDTH, GAME_HEIGHT);
    
    // Update game objects
    updateGame();
    
    // Draw game objects
    drawGame();
    updateUI(); // keep scores and UI fresh each frame
    
    // Check game state
    checkGameState();
    
    // Continue loop
    requestAnimationFrame(gameLoop);
}

// Update game objects
function updateGame() {
    // Update players
    player1.update();
    player2.update();
    
    // Update bullets
    bullets = bullets.filter(bullet => {
        bullet.update();
        return !bullet.isOffScreen();
    });
    
    // Update enemy bullets
    enemyBullets = enemyBullets.filter(bullet => {
        bullet.update();
        return !bullet.isOffScreen();
    });
    
    // Update enemies
    let shouldDrop = false;
    enemies.forEach(enemy => {
        enemy.update();
        if (enemy.shouldDrop()) {
            shouldDrop = true;
        }
    });
    
    if (shouldDrop) {
        enemies.forEach(enemy => enemy.drop());
    }
    
    // Update explosions
    explosions = explosions.filter(explosion => {
        explosion.update();
        return !explosion.isDead();
    });
    
    // Update power-ups
    powerUps = powerUps.filter(powerUp => {
        powerUp.update();
        return !powerUp.isOffScreen();
    });
    
    // Check collisions
    checkCollisions();
}

// Draw game objects
function drawGame() {
    // Draw stars background
    drawStars();
    
    // Draw game objects
    player1.draw();
    player2.draw();
    
    enemies.forEach(enemy => enemy.draw());
    bullets.forEach(bullet => bullet.draw());
    enemyBullets.forEach(bullet => bullet.draw());
    explosions.forEach(explosion => explosion.draw());
    powerUps.forEach(powerUp => powerUp.draw());

    if (bossActive && boss) {
        boss.draw();
    }
    
    // Debug mode - draw collision boxes
    if (debugMode) {
        ctx.strokeStyle = '#ff0000';
        ctx.lineWidth = 1;
        
        // Draw enemy collision boxes
        enemies.forEach(enemy => {
            ctx.strokeRect(enemy.x, enemy.y, enemy.width, enemy.height);
        });
        
        // Draw bullet collision boxes
        bullets.forEach(bullet => {
            ctx.strokeRect(bullet.x, bullet.y, bullet.width, bullet.height);
        });
        
        // Draw player collision boxes
        ctx.strokeStyle = '#00ff00';
        ctx.strokeRect(player1.x, player1.y, player1.width, player1.height);
        ctx.strokeRect(player2.x, player2.y, player2.width, player2.height);
    }
}

// Draw starfield background
function drawStars() {
    ctx.fillStyle = '#ffffff';
    for (let i = 0; i < 50; i++) {
        const x = (i * 37) % GAME_WIDTH;
        const y = (i * 73 + Date.now() * 0.01) % GAME_HEIGHT;
        ctx.fillRect(x, y, 1, 1);
    }
}

// Check collisions
function checkCollisions() {
    // Player bullets vs enemies
    const bulletsToRemove = [];
    const enemiesToRemove = [];
    
    for (let b = bullets.length - 1; b >= 0; b--) {
        const bullet = bullets[b];
        for (let e = enemies.length - 1; e >= 0; e--) {
            const enemy = enemies[e];
            if (checkCollision(bullet, { x: enemy.x, y: enemy.y, width: enemy.width, height: enemy.height })) {
                if (debugMode) {
                    console.log('HIT! Bullet at', bullet.x, bullet.y, 'hit enemy at', enemy.x, enemy.y);
                }
                bullets.splice(b, 1);
                enemies.splice(e, 1);
                
                // Create explosion
                explosions.push(new Explosion(enemy.x + enemy.width/2, enemy.y + enemy.height/2));
                
                // Attribute score to the shooter
                if (bullet.ownerId === 1) {
                    player1.score += enemy.points;
                } else if (bullet.ownerId === 2) {
                    player2.score += enemy.points;
                }
                
                // Random power-up drop
                if (Math.random() < 0.1) {
                    const type = Math.random() < 0.5 ? 'rapid' : 'wide';
                    powerUps.push(new PowerUp(enemy.x, enemy.y, type));
                }
                break; // bullet consumed
            }
        }
    }
    
    // Remove bullets and enemies (in reverse order to maintain indices)
    bulletsToRemove.reverse().forEach(index => bullets.splice(index, 1));
    enemiesToRemove.reverse().forEach(index => enemies.splice(index, 1));
    
    if (bulletsToRemove.length > 0 || enemiesToRemove.length > 0) {
        updateUI();
    }
    
    // Enemy bullets vs players
    const enemyBulletsToRemove = [];
    
    for (let eb = enemyBullets.length - 1; eb >= 0; eb--) {
        const bullet = enemyBullets[eb];
        for (const player of [player1, player2]) {
            if (checkCollision(bullet, { x: player.x, y: player.y, width: player.width, height: player.height })) {
                enemyBullets.splice(eb, 1);
                if (!player.takeDamage()) {
                    gameOver();
                    return;
                }
                updateUI();
                break;
            }
        }
    }
    
    // Power-ups vs players
    const powerUpsToRemove = [];
    
    powerUps.forEach((powerUp, powerUpIndex) => {
        [player1, player2].forEach(player => {
            if (checkCollision(powerUp, player)) {
                powerUpsToRemove.push(powerUpIndex);
                player.powerUp = powerUp.type;
                player.powerUpTimer = 300; // 5 seconds at 60fps
            }
        });
    });
    
    // Remove power-ups (in reverse order to maintain indices)
    powerUpsToRemove.reverse().forEach(index => powerUps.splice(index, 1));
    
    // Enemies vs players
    enemies.forEach(enemy => {
        [player1, player2].forEach(player => {
            if (checkCollision(enemy, player)) {
                if (!player.takeDamage()) {
                    gameOver();
                    return;
                }
                updateUI();
            }
        });
    });
}

// Check game state
function checkGameState() {
    // Check if all enemies are defeated
    if (!bossActive && enemies.length === 0) {
        // Spawn boss
        bossActive = true;
        boss = new Boss(level);
    }
    
    // Check if enemies reached the bottom
    enemies.forEach(enemy => {
        if (enemy.y + enemy.height >= GAME_HEIGHT - 100) {
            gameOver();
        }
    });

    // Boss updates and checks
    if (bossActive && boss) {
        boss.update();
        // Boss collisions with player bullets
        for (let b = bullets.length - 1; b >= 0; b--) {
            const bullet = bullets[b];
            if (checkCollision(bullet, { x: boss.x, y: boss.y, width: boss.width, height: boss.height })) {
                bullets.splice(b, 1);
                boss.health -= (bullet.ownerId ? 1 : 0.5); // player bullets hurt more
                if (boss.health <= 0) {
                    // Boss defeated
                    bossActive = false;
                    boss = null;
                    level++;
                    createEnemies();
                    break;
                }
            }
        }
    }
}

// Update UI
function updateUI() {
    document.getElementById('score1').textContent = player1.score;
    document.getElementById('score2').textContent = player2.score;
    document.getElementById('lives1').textContent = player1.lives;
    document.getElementById('lives2').textContent = player2.lives;
}

// Game over
function gameOver() {
    gameRunning = false;
    const gameOverScreen = document.getElementById('gameOver');
    const winnerText = document.getElementById('winner');
    
    if (player1.score > player2.score) {
        winnerText.textContent = `Player 1 wins with ${player1.score} points!`;
    } else if (player2.score > player1.score) {
        winnerText.textContent = `Player 2 wins with ${player2.score} points!`;
    } else {
        winnerText.textContent = `It's a tie! Both players scored ${player1.score} points!`;
    }
    
    gameOverScreen.style.display = 'block';
}

// Start game
function startGame() {
    document.getElementById('startScreen').style.display = 'none';
    document.getElementById('gameOver').style.display = 'none';
    gameRunning = true;
    initGame();
    gameLoop();
}

// Restart game
function restartGame() {
    document.getElementById('gameOver').style.display = 'none';
    startGame();
}

// Input handling
document.addEventListener('keydown', (e) => {
    keys[e.code] = true;
    
    // Handle shooting
    if (gameRunning) {
        if (e.code === 'Space') {
            player1.shoot();
        } else if (e.code === 'Enter') {
            player2.shoot();
        }
    }
});

document.addEventListener('keyup', (e) => {
    keys[e.code] = false;
});

// Pause game with P key, Debug mode with B key
document.addEventListener('keydown', (e) => {
    if (e.code === 'KeyP' && gameRunning) {
        gamePaused = !gamePaused;
        if (!gamePaused) {
            gameLoop();
        }
    }
    if (e.code === 'KeyB') {
        debugMode = !debugMode;
        console.log('Debug mode:', debugMode ? 'ON' : 'OFF');
    }
});

// Initialize the game
window.addEventListener('load', () => {
    // Show start screen
    document.getElementById('startScreen').style.display = 'block';
});
