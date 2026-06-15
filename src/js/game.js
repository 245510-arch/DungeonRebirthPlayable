const WIDTH = 1280;
const HEIGHT = 720;
const SAVE_KEY = "dungeon_rebirth_playable_save";

const saveDefaults = {
  gold: 0,
  totalClears: 0,
  rebirths: 0,
  highestRoom: 1
};

function loadSave() {
  try {
    return { ...saveDefaults, ...JSON.parse(localStorage.getItem(SAVE_KEY)) };
  } catch {
    return { ...saveDefaults };
  }
}

function saveGame(save) {
  localStorage.setItem(SAVE_KEY, JSON.stringify(save));
}

class MenuScene extends Phaser.Scene {
  constructor() {
    super("MenuScene");
  }

  create() {
    this.cameras.main.setBackgroundColor("#0f172a");

    this.add.text(WIDTH / 2, 80, "DUNGEON REBIRTH", {
      fontSize: "44px",
      fill: "#ffffff"
    }).setOrigin(0.5);

    this.add.text(WIDTH / 2, 145, "Choose your hero", {
      fontSize: "22px",
      fill: "#cbd5e1"
    }).setOrigin(0.5);

    this.add.rectangle(WIDTH / 2, HEIGHT / 2, WIDTH - 48, HEIGHT - 72, 0x0f172a)
      .setStrokeStyle(2, 0x334155);

    const sword = this.add.rectangle(WIDTH / 2 - 180, 285, 280, 180, 0x1e293b)
      .setStrokeStyle(3, 0x38bdf8)
      .setInteractive({ useHandCursor: true });

    const mage = this.add.rectangle(WIDTH / 2 + 180, 285, 280, 180, 0x1e293b)
      .setStrokeStyle(3, 0xa78bfa)
      .setInteractive({ useHandCursor: true });

    this.add.text(sword.x, sword.y - 48, "SWORD", {
      fontSize: "34px",
      fill: "#38bdf8",
      fontStyle: "bold"
    }).setOrigin(0.5);

    this.add.text(sword.x, sword.y + 10, "Close-range slashes\nHigh HP durability\nFast melee combat", {
      fontSize: "18px",
      fill: "#e2e8f0",
      align: "center",
      lineSpacing: 6
    }).setOrigin(0.5);

    this.add.text(mage.x, mage.y - 48, "MAGE", {
      fontSize: "34px",
      fill: "#a78bfa",
      fontStyle: "bold"
    }).setOrigin(0.5);

    this.add.text(mage.x, mage.y + 10, "Ranged magic bolts\nHigh burst damage\nStay behind the front line", {
      fontSize: "18px",
      fill: "#e2e8f0",
      align: "center",
      lineSpacing: 6
    }).setOrigin(0.5);

    this.add.text(WIDTH / 2, 430, "Click your hero and conquer the dungeon.", {
      fontSize: "18px",
      fill: "#94a3b8",
      align: "center"
    }).setOrigin(0.5);

    const save = loadSave();
    this.add.text(WIDTH / 2, 455, `Gold: ${save.gold} | Clears: ${save.totalClears} | Rebirths: ${save.rebirths}`, {
      fontSize: "18px",
      fill: "#fde68a"
    }).setOrigin(0.5);

    sword.on("pointerover", () => sword.setFillStyle(0x334155));
    sword.on("pointerout", () => sword.setFillStyle(0x1e293b));
    mage.on("pointerover", () => mage.setFillStyle(0x334155));
    mage.on("pointerout", () => mage.setFillStyle(0x1e293b));

    sword.on("pointerdown", () => this.scene.start("DungeonScene", { role: "Sword" }));
    mage.on("pointerdown", () => this.scene.start("DungeonScene", { role: "Mage" }));
  }
}

class DungeonScene extends Phaser.Scene {
  constructor() {
    super("DungeonScene");
  }

  init(data) {
    this.role = data.role || "Sword";
  }

  create() {
    this.save = loadSave();

    this.roomNumber = 1;
    this.playerLevel = 1;
    this.xp = 0;
    this.roomCleared = false;
    this.attackReady = true;
    this.dashReady = true;

    this.worldWidth = this.scale.width;
    this.worldHeight = this.scale.height;

    this.stats = this.role === "Sword"
      ? { maxHp: 130, hp: 130, speed: 205, damage: 28, attackCooldown: 420, range: 58 }
      : { maxHp: 90, hp: 90, speed: 220, damage: 20, attackCooldown: 520, range: 320 };

    this.cameras.main.setBackgroundColor("#111827");

    this.keys = this.input.keyboard.addKeys({
      up: "W",
      down: "S",
      left: "A",
      right: "D",
      attack: "SPACE",
      dash: "SHIFT",
      enter: "ENTER",
      menu: "ESC"
    });

    this.enemies = this.physics.add.group();
    this.projectiles = this.add.group(); // managed manually for reliable movement
    this._projectiles = [];

    this.createRoom();
    this.createPlayer();
    this.physics.add.collider(this.player, this.obstacles);
    this.physics.add.collider(this.enemies, this.obstacles);

    // create a small bolt texture once for mage projectiles
    if (!this.textures.exists('bolt')) {
      const g = this.add.graphics();
      g.fillStyle(0xc084fc, 1);
      g.fillCircle(7, 7, 7);
      g.generateTexture('bolt', 14, 14);
      g.destroy();
    }

    this.aimGraphics = this.add.graphics().setDepth(6);
    this.aimGraphics.setVisible(true);
    this.aimAngle = 0;
    this.input.on('pointerdown', pointer => this.pointerAttack(pointer));
    this.input.on('pointermove', pointer => this.updateAim(pointer));
    this.updateAim(this.input.activePointer);

    // Hide aim graphics when scene is paused or shutdown (e.g., when opening the menu)
    this.events.on('pause', () => {
      if (this.aimGraphics) this.aimGraphics.setVisible(false);
    });

    this.events.on('shutdown', () => {
      if (this.aimGraphics) {
        this.aimGraphics.clear();
        this.aimGraphics.setVisible(false);
      }
    });

    this.events.on('resume', () => {
      if (this.aimGraphics) {
        this.aimGraphics.setVisible(true);
        this.updateAim(this.input.activePointer);
      }
    });

    this.physics.add.overlap(this.player, this.enemies, this.enemyTouchPlayer, null, this);

    this.ui = this.add.text(18, 14, "", {
      fontSize: "17px",
      fill: "#ffffff"
    }).setDepth(10);

    this.centerText = this.add.text(this.worldWidth / 2, this.worldHeight / 2, "", {
      fontSize: "28px",
      fill: "#ffffff",
      align: "center",
      backgroundColor: "#0f172a",
      padding: { x: 20, y: 14 }
    }).setOrigin(0.5).setDepth(11).setVisible(false);

    this.spawnRoomContent();
    this.updateUI();
  }

  createRoom() {
    const roomMarginX = 40;
    const roomMarginY = 60;
    const roomWidth = Math.max(this.worldWidth - roomMarginX * 2, 760);
    const roomHeight = Math.max(this.worldHeight - roomMarginY * 2, 420);

    this.room = this.add.rectangle(this.worldWidth / 2, this.worldHeight / 2, roomWidth, roomHeight, 0x1e293b)
      .setStrokeStyle(5, 0x475569);

    this.door = this.add.rectangle(this.worldWidth - 60, this.worldHeight / 2, 44, 130, 0x64748b)
      .setStrokeStyle(2, 0xe2e8f0);

    this.add.text(this.worldWidth - 80, this.worldHeight / 2 - 72, "DOOR", {
      fontSize: "13px",
      fill: "#ffffff"
    });

    this.obstacles = this.physics.add.staticGroup();

    for (let i = 0; i < 4; i++) {
      const x = Phaser.Math.Between(200, this.worldWidth - 240);
      const y = Phaser.Math.Between(150, this.worldHeight - 160);
      const rock = this.add.rectangle(x, y, 42, 42, 0x334155).setStrokeStyle(2, 0x475569);
      this.physics.add.existing(rock, true);
      this.obstacles.add(rock);
    }
  }

  createPlayer() {
    const color = this.role === "Sword" ? 0x38bdf8 : 0xa78bfa;

    this.player = this.add.circle(90, this.worldHeight / 2, 22, color).setDepth(5);
    this.physics.add.existing(this.player);
    this.player.body.setCircle(22);
    this.player.body.setCollideWorldBounds(true);
  }

  spawnRoomContent() {
    this.roomCleared = false;
    this.door.fillColor = 0x64748b;

    const isFinalBoss = this.roomNumber === 25;
    const isMiniBoss = this.roomNumber % 5 === 0;

    if (isFinalBoss) {
        this.spawnEnemy(this.worldWidth / 2, this.worldHeight / 2, "FinalBoss");
    } else if (isMiniBoss) {
        this.spawnEnemy(this.worldWidth / 2, this.worldHeight / 2, "MiniBoss");
    } else {
      const count = 2 + Math.floor(this.roomNumber / 3);
      for (let i = 0; i < count; i++) {
        this.spawnEnemy(
            Phaser.Math.Between(200, this.worldWidth - 220),
            Phaser.Math.Between(160, this.worldHeight - 120),
          "Normal"
        );
      }
    }
  }

  spawnEnemy(x, y, type) {
    const isBoss = type !== "Normal";
    const size = type === "FinalBoss" ? 80 : type === "MiniBoss" ? 56 : 34;
    const color = type === "FinalBoss" ? 0xdc2626 : type === "MiniBoss" ? 0xf97316 : 0x22c55e;

    const enemy = this.add.rectangle(x, y, size, size, color).setDepth(4);
    this.physics.add.existing(enemy);

    enemy.type = type;
    enemy.hp = type === "FinalBoss" ? 800 : type === "MiniBoss" ? 260 : 60 + this.roomNumber * 7;
    enemy.maxHp = enemy.hp;
    enemy.damage = type === "FinalBoss" ? 30 : type === "MiniBoss" ? 18 : 12;
    enemy.speed = type === "FinalBoss" ? 55 : type === "MiniBoss" ? 72 : 95;
    enemy.xp = type === "FinalBoss" ? 500 : type === "MiniBoss" ? 150 : 35;
    enemy.gold = type === "FinalBoss" ? 300 : type === "MiniBoss" ? 80 : 12;

    this.enemies.add(enemy);
  }

  update(time, delta) {
    // core update loop
    this.movePlayer();
    this.updateAim(this.input.activePointer);
    this.moveEnemies();
    this.updateProjectiles(delta);
    this.handleAttack();
    this.handleDash();
    this.handleDoor();
    this.updateUI();

    if (Phaser.Input.Keyboard.JustDown(this.keys.menu)) {
      this.scene.start("MenuScene");
    }
  }

  movePlayer() {
    let vx = 0;
    let vy = 0;

    if (this.keys.up.isDown) vy -= 1;
    if (this.keys.down.isDown) vy += 1;
    if (this.keys.left.isDown) vx -= 1;
    if (this.keys.right.isDown) vx += 1;

    if (vx === 0 && vy === 0) {
      this.player.body.setVelocity(0, 0);
      return;
    }

    const len = Math.hypot(vx, vy) || 1;
    this.player.body.setVelocity((vx / len) * this.stats.speed, (vy / len) * this.stats.speed);
  }

  moveEnemies() {
    this.enemies.children.iterate(enemy => {
      if (!enemy || !enemy.active) return;
      const angle = Phaser.Math.Angle.Between(enemy.x, enemy.y, this.player.x, this.player.y);
      enemy.body.setVelocity(Math.cos(angle) * enemy.speed, Math.sin(angle) * enemy.speed);
    });
  }

  handleAttack() {
    if (!Phaser.Input.Keyboard.JustDown(this.keys.attack)) return;
    if (!this.attackReady) return;

    this.attackReady = false;
    this.time.delayedCall(this.stats.attackCooldown, () => this.attackReady = true);

    if (this.role === "Sword") {
      this.swordAttack();
    } else {
      this.mageAttack();
    }
  }

  swordAttack(pointer) {
    const targetAngle = pointer && pointer.worldX !== undefined
      ? Phaser.Math.Angle.Between(this.player.x, this.player.y, pointer.worldX, pointer.worldY)
      : this.aimAngle;

    const slashRange = this.stats.range + 20;
    const coneHalf = Phaser.Math.DegToRad(36);
    const startAngle = targetAngle - coneHalf;
    const endAngle = targetAngle + coneHalf;

    const p1x = this.player.x + Math.cos(startAngle) * slashRange;
    const p1y = this.player.y + Math.sin(startAngle) * slashRange;
    const p2x = this.player.x + Math.cos(endAngle) * slashRange;
    const p2y = this.player.y + Math.sin(endAngle) * slashRange;

    const slash = this.add.graphics({ fillStyle: { color: 0xfacc15, alpha: 0.25 } }).setDepth(6);
    const segments = 12;
    const step = (endAngle - startAngle) / segments;
    let prevX = this.player.x + Math.cos(startAngle) * slashRange;
    let prevY = this.player.y + Math.sin(startAngle) * slashRange;
    for (let s = 1; s <= segments; s++) {
      const a = startAngle + s * step;
      const curX = this.player.x + Math.cos(a) * slashRange;
      const curY = this.player.y + Math.sin(a) * slashRange;
      slash.fillTriangle(this.player.x, this.player.y, prevX, prevY, curX, curY);
      prevX = curX; prevY = curY;
    }
    this.time.delayedCall(120, () => slash.destroy());

    this.enemies.children.iterate(enemy => {
      if (!enemy || !enemy.active) return;

      const dist = Phaser.Math.Distance.Between(this.player.x, this.player.y, enemy.x, enemy.y);
      if (dist > slashRange) return;

      const enemyAngle = Phaser.Math.Angle.Between(this.player.x, this.player.y, enemy.x, enemy.y);
      const delta = Phaser.Math.Angle.Wrap(enemyAngle - targetAngle);
      if (Math.abs(delta) <= coneHalf) {
        this.damageEnemy(enemy, this.stats.damage);
      }
    });
  }

  mageAttack(pointer) {
    let targetAngle = pointer && pointer.worldX !== undefined
      ? Phaser.Math.Angle.Between(this.player.x, this.player.y, pointer.worldX, pointer.worldY)
      : this.aimAngle;

    if (!Number.isFinite(targetAngle)) targetAngle = this.aimAngle || 0;

    const vx = Math.cos(targetAngle) * 430;
    const vy = Math.sin(targetAngle) * 430;

    // spawn as a simple image and manage motion manually
    const bolt = this.add.image(this.player.x, this.player.y, 'bolt').setDepth(6);
    bolt.damage = this.stats.damage;
    // keep movement data separately to avoid relying on GameObject custom properties
    this.projectiles.add(bolt);
    this._projectiles.push({ obj: bolt, vx: vx, vy: vy, spawnTime: this.time.now });
  }

  updateAim(pointer) {
    if (!pointer) return;
    const x = pointer.worldX !== undefined ? pointer.worldX : pointer.x;
    const y = pointer.worldY !== undefined ? pointer.worldY : pointer.y;
    this.aimAngle = Phaser.Math.Angle.Between(this.player.x, this.player.y, x, y);
    this.drawAimArrow(this.aimAngle);
  }

  drawAimArrow(angle) {
    // small triangle near the player pointing in `angle`
    const triLength = 28; // distance from player to triangle tip
    const baseOffset = 10; // distance from player to base center
    const baseHalf = 9; // half width of the triangle base

    const tipX = this.player.x + Math.cos(angle) * triLength;
    const tipY = this.player.y + Math.sin(angle) * triLength;

    const baseX = this.player.x + Math.cos(angle) * baseOffset;
    const baseY = this.player.y + Math.sin(angle) * baseOffset;

    const perp = angle + Math.PI / 2;
    const leftX = baseX + Math.cos(perp) * baseHalf;
    const leftY = baseY + Math.sin(perp) * baseHalf;
    const rightX = baseX - Math.cos(perp) * baseHalf;
    const rightY = baseY - Math.sin(perp) * baseHalf;

    this.aimGraphics.clear();
    this.aimGraphics.fillStyle(0xfacc15, 0.95);
    this.aimGraphics.fillTriangle(tipX, tipY, leftX, leftY, rightX, rightY);
  }

  pointerAttack(pointer) {
    if (!this.attackReady) return;

    this.attackReady = false;
    this.time.delayedCall(this.stats.attackCooldown, () => this.attackReady = true);

    if (this.role === "Sword") {
      this.swordAttack(pointer);
    } else {
      this.mageAttack(pointer);
    }
  }

  getNearestEnemy() {
    let nearest = null;
    let best = Infinity;

    this.enemies.children.iterate(enemy => {
      if (!enemy || !enemy.active) return;
      const dist = Phaser.Math.Distance.Between(this.player.x, this.player.y, enemy.x, enemy.y);
      if (dist < best) {
        best = dist;
        nearest = enemy;
      }
    });

    return nearest;
  }

  handleDash() {
    if (!Phaser.Input.Keyboard.JustDown(this.keys.dash)) return;
    if (!this.dashReady) return;

    this.dashReady = false;

    let vx = 0;
    let vy = 0;

    if (this.keys.left.isDown) vx -= 1;
    if (this.keys.right.isDown) vx += 1;
    if (this.keys.up.isDown) vy -= 1;
    if (this.keys.down.isDown) vy += 1;

    if (vx === 0 && vy === 0) return;

    const len = Math.hypot(vx, vy) || 1;
    this.player.body.setVelocity((vx / len) * 650, (vy / len) * 650);

    this.tweens.add({ targets: this.player, alpha: 0.35, duration: 100, yoyo: true });
    this.time.delayedCall(850, () => this.dashReady = true);
  }

  updateProjectiles(delta) {
    const toRemove = [];
    for (let i = this._projectiles.length - 1; i >= 0; i--) {
      const rec = this._projectiles[i];
      const p = rec.obj;
      if (!p || !p.active) {
        this._projectiles.splice(i, 1);
        continue;
      }

      p.x += rec.vx * (delta / 1000);
      p.y += rec.vy * (delta / 1000);

      // lifetime
      if (this.time.now - rec.spawnTime > 900) {
        toRemove.push({ obj: p, index: i });
        continue;
      }

      // collision against enemies
      let hit = false;
      this.enemies.children.iterate(e => {
        if (!e || !e.active) return;
        const d = Phaser.Math.Distance.Between(p.x, p.y, e.x, e.y);
        if (d < (e.width || 24) / 2 + 6) {
          this.projectileHitEnemy(p, e);
          hit = true;
        }
      });
      if (hit) toRemove.push({ obj: p, index: i });
    }

    toRemove.forEach(r => {
      if (r.obj && r.obj.destroy) r.obj.destroy();
      if (Number.isInteger(r.index)) this._projectiles.splice(r.index, 1);
    });
  }

  projectileHitEnemy(projectile, enemy) {
    projectile.destroy();
    this.damageEnemy(enemy, projectile.damage);
  }

  damageEnemy(enemy, amount) {
    enemy.hp -= amount;

    const txt = this.add.text(enemy.x, enemy.y - 20, String(amount), {
      fontSize: "14px",
      fill: "#fde68a"
    }).setOrigin(0.5).setDepth(20);

    this.tweens.add({
      targets: txt,
      y: txt.y - 22,
      alpha: 0,
      duration: 400,
      onComplete: () => txt.destroy()
    });

    this.tweens.add({
      targets: enemy,
      scaleX: 1.15,
      scaleY: 1.15,
      duration: 70,
      yoyo: true
    });

    if (enemy.hp <= 0) {
      this.killEnemy(enemy);
    }
  }

  killEnemy(enemy) {
    this.gainXP(enemy.xp);
    this.save.gold += enemy.gold;
    enemy.destroy();

    if (this.enemies.countActive(true) === 0) {
      this.clearRoom();
    }
  }

  enemyTouchPlayer(player, enemy) {
    if (!enemy.lastHit) enemy.lastHit = 0;
    if (this.time.now - enemy.lastHit < 650) return;

    enemy.lastHit = this.time.now;
    this.stats.hp -= enemy.damage;
    this.cameras.main.shake(90, 0.005);

    if (this.stats.hp <= 0) {
      this.gameOver();
    }
  }

  gainXP(amount) {
    this.xp += amount;
    const needed = this.playerLevel * 100;

    if (this.xp >= needed) {
      this.xp -= needed;
      this.playerLevel++;
      this.stats.maxHp += 10;
      this.stats.hp = this.stats.maxHp;
      this.stats.damage += this.role === "Sword" ? 4 : 3;

      this.showMessage(`LEVEL UP!\nLevel ${this.playerLevel}\n+HP and +Damage`, 1200);
    }
  }

  clearRoom() {
    this.roomCleared = true;
    this.door.fillColor = 0x22c55e;

    if (this.roomNumber === 25) {
      this.save.totalClears++;
      this.save.gold += 500;
      saveGame(this.save);
      this.showMessage("Final Boss defeated!\nDungeon cleared.\nClick to return to menu.", 999999);
      this.input.once("pointerdown", () => this.scene.start("MenuScene"));
    } else {
      this.showMessage("Room cleared!\nEnter the green door.", 900);
    }
  }

  handleDoor() {
    if (!this.roomCleared || this.roomNumber >= 25) return;

    const dist = Phaser.Math.Distance.Between(this.player.x, this.player.y, this.door.x, this.door.y);
    if (dist < 65) {
      this.nextRoom();
    }
  }

  nextRoom() {
    this.roomNumber++;
    this.save.highestRoom = Math.max(this.save.highestRoom, this.roomNumber);
    saveGame(this.save);

    this.player.x = 120;
    this.player.y = this.worldHeight / 2;

    this.projectiles.clear(true, true);
    this._projectiles.length = 0;
    this.spawnRoomContent();

    const type = this.roomNumber === 25 ? "FINAL BOSS" : this.roomNumber % 5 === 0 ? "MINI BOSS" : "COMBAT";
    this.showMessage(`Room ${this.roomNumber}\n${type}`, 700);
  }

  showMessage(text, duration) {
    this.centerText.setText(text).setVisible(true);
    this.time.delayedCall(duration, () => this.centerText.setVisible(false));
  }

  gameOver() {
    saveGame(this.save);
    this.physics.pause();

    this.centerText.setText("YOU DIED\nClick to return to menu")
      .setVisible(true);

    this.input.once("pointerdown", () => this.scene.start("MenuScene"));
  }

  updateUI() {
    this.ui.setText(
      `Class: ${this.role} | Room: ${this.roomNumber}/25 | Level: ${this.playerLevel} | XP: ${this.xp}/${this.playerLevel * 100}\n` +
      `HP: ${Math.max(0, Math.ceil(this.stats.hp))}/${this.stats.maxHp} | Damage: ${this.stats.damage} | Gold: ${this.save.gold}`
    );
  }
}

const config = {
  type: Phaser.AUTO,
  width: WIDTH,
  height: HEIGHT,
  parent: "game",
  scale: {
    mode: Phaser.Scale.FIT,
    autoCenter: Phaser.Scale.CENTER_BOTH
  },
  physics: {
    default: "arcade",
    arcade: {
      debug: false
    }
  },
  scene: [MenuScene, DungeonScene]
};

const dungeonRebirth = new Phaser.Game(config);
window.dungeonRebirth = dungeonRebirth;
