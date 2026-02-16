// --- BOT STARTUP ---
require('dotenv').config();
const { Client, GatewayIntentBits, Events, EmbedBuilder, SlashCommandBuilder, PermissionFlagsBits } = require('discord.js');
const sqlite3 = require('sqlite3').verbose();
const path = require('path');

// --- DATABASE SETUP ---
console.log('[SETUP] Initializing database...');
const db = new sqlite3.Database(path.join(__dirname, 'database.sqlite'), (err) => {
    if (err) {
        console.error('[SETUP][ERROR] Error opening database:', err.message);
    } else {
        console.log('[SETUP] Successfully connected to the SQLite database.');
    }
});

// Create tables if they don't exist
db.serialize(() => {
    console.log('[SETUP] Ensuring database tables exist...');
    db.run("CREATE TABLE IF NOT EXISTS guild_settings (guild_id TEXT PRIMARY KEY, monitored_channel_id TEXT, output_channel_id TEXT, announcement_channel_id TEXT, ignored_users TEXT, ignored_roles TEXT, ping_user INTEGER, punishment_multiplier REAL, periodic_message_enabled INTEGER, periodic_message_content TEXT)", (err) => {
        if(err) console.error('[SETUP][ERROR] Failed to create guild_settings table:', err.message);
        else console.log('[SETUP] guild_settings table is ready.');
    });
    db.run("CREATE TABLE IF NOT EXISTS timeout_history (user_id TEXT, guild_id TEXT, word TEXT, timestamp DATETIME DEFAULT CURRENT_TIMESTAMP)", (err) => {
        if(err) console.error('[SETUP][ERROR] Failed to create timeout_history table:', err.message);
        else console.log('[SETUP] timeout_history table is ready.');
    });
});

// --- HELPER FUNCTIONS ---
function getGuildSettings(guildId, callback) {
    db.get("SELECT * FROM guild_settings WHERE guild_id = ?", [guildId], (err, row) => {
        if (err) {
            console.error(`[DB][ERROR] Could not fetch settings for guild ${guildId}:`, err);
            callback({});
        } else {
            const settings = row ? {
                ...row,
                ignored_users: row.ignored_users ? JSON.parse(row.ignored_users) : [],
                ignored_roles: row.ignored_roles ? JSON.parse(row.ignored_roles) : [],
                ping_user: !!row.ping_user,
                periodic_message_enabled: !!row.periodic_message_enabled,
            } : {
                monitored_channel_id: null, output_channel_id: null, announcement_channel_id: null,
                ignored_users: [], ignored_roles: [], ping_user: false,
                punishment_multiplier: 1.0, periodic_message_enabled: false, periodic_message_content: null,
            };
            callback(settings);
        }
    });
}

function setGuildSetting(guildId, column, value) {
    console.log(`[DB] Updating setting for guild ${guildId}: ${column} = ${value}`);
    const sql = `INSERT INTO guild_settings (guild_id, ${column}) VALUES (?, ?) ON CONFLICT(guild_id) DO UPDATE SET ${column} = excluded.${column}`;
    db.run(sql, [guildId, value], (err) => {
        if (err) console.error(`[DB][ERROR] Failed to set ${column} for guild ${guildId}:`, err.message);
        else console.log(`[DB] Successfully updated ${column} for guild ${guildId}.`);
    });
}

function addTimeoutEntry(userId, guildId, word) {
    console.log(`[DB] Logging timeout for user ${userId} in guild ${guildId} for word "${word}".`);
    db.run("INSERT INTO timeout_history (user_id, guild_id, word) VALUES (?, ?, ?)", [userId, guildId, word], (err) => {
        if (err) console.error("[DB][ERROR] Error adding timeout entry:", err.message);
    });
}

// --- CONFIGURATION ---
const BANNED_WORDS = {    "sampson": 2, "samson": 2, "sam's son": 2, "same son": 2, "sam soon": 2,
"sand son": 2, "samp son": 2, "jamson": 2, "samsun": 2, "zamson": 2,
"jorai": 2, "joray": 2, "joraye": 2, "jori": 2, "jo ray": 2,
"to arrive": 2, "jor-eye": 2, "joe rye": 2, "draw her": 2, "to arrive": 2,
"samp sin": 2, "samsin": 2, "sam pin": 2, "sapson": 2, "sam sun": 2,
"samzun": 2, "samsen": 2, "samzen": 2, "shamson": 2, "champ son": 2,
"jorrae": 2, "jorre": 2, "jor raye": 2, "jooray": 2, "jorreh": 2,
"joraiy": 2, "jorayee": 2, "joraiye": 2, "jor-eye-uh": 2, "joraya": 2,
"sam pon": 2, "sam pawn": 2, "sampun": 2, "samphson": 2, "sam pson": 2,
"zam sun": 2, "samphun": 2, "sampson": 2, "samphsen": 2, "samphsonn": 2,
"jorayeah": 2, "joriya": 2, "joriyae": 2, "jorayah": 2, "joraiyah": 2,
"jorayuh": 2, "joria": 2, "joriah": 2, "jorra": 2, "jorayh": 2,"hawashi": 2,
"hawashiie": 2, "hawashee": 2, "hawashy": 2, "hawashey": 2, "hawashiye": 2, "hawashie": 2, "hawashii": 2, "hawashiy": 2, "hawashiya": 2,
"hawashyah": 2, "hawashiyae": 2, "hawashiyo": 2, "hawashyu": 2, "hawashu": 2,
"hawashiuh": 2, "hawashuh": 2, "hawashae": 2, "hawasheeuh": 2, "hawashe": 2,
"hawa she": 2, "ha washi": 2, "hawa shee": 2, "ha washy": 2, "ha washee": 2,
"huh washi": 2, "howashi": 2, "howashee": 2, "howashy": 2, "howashie": 2,
"hawoshi": 2, "hawoshee": 2, "hawoshy": 2, "hawoshey": 2, "hawoshiye": 2,
"hawoshe": 2, "hawashi yo": 2, "hawashi yah": 2, "hawashi ya": 2, "hawashi yuh": 2,
"hawazhi": 2, "hawazhee": 2, "hawazhy": 2, "hawazhey": 2, "hawazhiye": 2,
"hawassi": 2, "hawassee": 2, "washy": 2, "hawassey": 2, "hawassie": 2,
"hawashi h": 2, "hawash e": 2, "hawashy e": 2, "a washie": 2, "hawashyuh": 2,
"hawashiyah": 2, "hawashiyoah": 2, "hawashia": 2, "hawashieh": 2, "hawashi eh": 2, "elkins": 10, "elkens": 9, "elkinz": 9, "elkin": 9, "ellkins": 8,
"ellkens": 8, "elkins": 8, "elkinsz": 8, "elcins": 8, "elkenss": 8,
"elkinns": 8, "elkyns": 7, "elkynz": 7, "elkensz": 7, "elkinn": 7,
"elkinsy": 7, "elkinss": 7, "elkyn": 6, "ellkin": 6, "ellkinns": 6,
"elkinsa": 6, "elkinza": 6, "elkinsah": 6, "elkinzah": 6, "elkensah": 6,
"elkinso": 6, "elkenso": 6, "elkinzo": 6, "elkensoah": 5, "elkinsuh": 6,
"elkinsyuh": 5, "elkensy": 6, "elkensuh": 5, "elkinseh": 6, "elkinzeh": 6,
"elkenseh": 6, "ellkinz": 7, "ellkinss": 7, "elkinnz": 7, "elkinzee": 6,
"elkensea": 6, "elkinsea": 6, "elkinsay": 6, "elkensay": 6, "elkinzay": 6,
"elkinsey": 6, "elkensey": 6, "elkinzie": 6, "elkensie": 6, "elkinsie": 6,
"elkince": 5, "elkynts": 5, "elkints": 5, "alecins": 5, "helkins": 7,
"yelkins": 6, "delkins": 6, "melkins": 6, "felkins": 6, "kelkins": 7, "elkins park": 10, "elkens park": 9, "elkinz park": 9, "elkin park": 9, "ellkins park": 8,
"ellkens park": 8, "elkins park": 8, "elkins parks": 8, "elcins park": 8, "elkinns park": 8,
"elkyns park": 7, "elkens parke": 7, "elkins parq": 7, "elkins parkk": 7, "elkins parc": 7,
"elkins bark": 7, "elkins dark": 6, "elkins spark": 7, "elkins lark": 6, "elkins ark": 6,
"elkens bark": 6, "elkinz bark": 6, "ellkins bark": 6, "elkins parkh": 7, "elkins parkz": 7,
"elkins parkes": 7, "elkins parka": 6, "elkins parko": 6, "elkins parkah": 6, "elkins parku": 6,
"elkins parkeh": 6, "elkens parq": 6, "elkinz parq": 6, "ellkins parq": 6, "elkins parkeh": 6,
"elkins parkee": 6, "elkins parcie": 5, "elkins parcy": 5, "elkins parky": 7, "elkins parkey": 7,
"helkins park": 7, "yelkins park": 6, "delkins park": 6, "melkins park": 6, "felkins park": 6,
"kelkins park": 7, "elkynts park": 5, "elkints park": 5, "alecins park": 5, "elkins part": 6,
"elkins perk": 6, "elkins pork": 6, "elkins parkway": 6, "elkins par": 5, "elkins prk": 6,
"elkens prk": 5, "elkinz prk": 5, "ellkins prk": 5, "elkins paark": 7, "elkins pahrk": 6, "xavier": 10, "zavier": 9, "xavvier": 9, "xavire": 9, "xaviyer": 8,
"xavyer": 8, "zavvier": 8, "zavire": 8, "xayvier": 8, "xayver": 8,
"xaviera": 7, "xavierh": 7, "xavierz": 7, "xaviere": 7, "xavierr": 7,
"xaviyah": 7, "xaviyar": 7, "xavieh": 7, "xaveer": 8, "zaveer": 8,
"xavear": 7, "zavear": 7, "xavir": 7, "zavir": 7, "xavyr": 6,
"xavyir": 6, "xavyar": 6, "xaveeyr": 6, "xaviehrr": 6, "xaveehr": 6,
"savier": 7, "savvier": 7, "savyer": 7, "zavyer": 7, "xayveer": 7,
"xaeveer": 6, "xaveir": 8, "zaveir": 8, "xavie": 7, "zavie": 7,
"xavion": 6, "zavion": 6, "xavian": 6, "zavian": 6, "xaviero": 6,
"xavieraah": 5, "xaviah": 6, "zaviah": 6, "xaviel": 5, "zaviel": 5,
"xaver": 8, "zaver": 8, "xavur": 6, "zavur": 6, "xaveor": 6,
"xavior": 7, "zavior": 7, "xavierre": 7, "zavierre": 7, "xaviyur": 5, "morelli": 10, "morelli": 10, "morelie": 9, "morely": 9, "morrelly": 9,
"morrelie": 9, "morally": 8, "moralee": 8, "morreli": 9, "morrelie": 9,
"morali": 7, "moraleeuh": 6, "morelliuh": 7, "morelliie": 8, "morelly": 9,
"morrely": 8, "moreley": 8, "morrellye": 8, "morrellee": 8, "moraliye": 6,
"morallye": 7, "morallee": 8, "morellie": 9, "morrellyuh": 6, "morelliha": 6,
"morellia": 7, "morellio": 6, "morelliu": 6, "morrelio": 6, "morrelia": 7,
"morrelioh": 5, "morrelli": 9, "morrellie": 9, "morrelleeuh": 6, "moraliuh": 5,
"morel": 7, "morrel": 8, "morelliay": 6, "morrellyay": 6, "morelliye": 7,
"moraly": 6, "moraliie": 6, "moralleeah": 5, "moraleeha": 5, "morellihae": 5,
"morelliuhh": 5, "morrellyee": 6, "morrelley": 7, "moreleyuh": 5, "moraleeay": 5,
"morellye": 8, "morreliee": 8, "morelliayuh": 5, "morreliah": 6, "morrellyah": 6,
"morrelle": 8, "morelle": 8, "morrelleh": 6, "morelleh": 6, "morrelleyuh": 5, "aldo": 10, "alldo": 9, "aldoe": 9, "aldoh": 9, "aldough": 8,
"alldoh": 8, "alldoe": 8, "aldoah": 8, "aldoeuh": 7, "aldowe": 7,
"aldow": 7, "aldoa": 8, "alduh": 7, "aldu": 7, "aldoo": 9,
"alldoo": 8, "alldough": 7, "aldowh": 6, "alldoa": 6, "aldoha": 6,
"aldoya": 6, "aldoia": 6, "aldoiyah": 5, "alldoya": 5, "aldougha": 6,
"aldor": 6, "aldore": 6, "aldorh": 5, "aldowr": 5, "aldoughr": 5,
"haldo": 7, "baldo": 8, "caldo": 8, "daldo": 8, "faldo": 7,
"galdo": 7, "maldo": 7, "paldo": 7, "raldo": 7, "waldo": 8,
"yaldoh": 6, "zaldo": 6, "aldon": 6, "aldone": 6, "aldohh": 7,
"aldoee": 8, "aldoughh": 6, "aldoey": 7, "aldoay": 6, "aldoeah": 5,
"aldou": 7, "aldoux": 5, "aldot": 6, "aldotuh": 5, "aldoes": 6,
"alldoes": 6, "aldoz": 7, "alldoz": 6, "aldoeh": 7, "aldoeyuh": 5, "school lane": 10, "skool lane": 9, "school laine": 9, "school lain": 9, "school lan": 9,
"school lann": 8, "school lanne": 8, "school layne": 8, "school leyn": 8, "school leyne": 8,
"school lean": 8, "school leane": 7, "school leen": 7, "school leene": 7, "school line": 8,
"school lyne": 8, "school liane": 7, "school lyan": 7, "school lian": 7, "school lainey": 7,
"skool laine": 8, "skool lain": 8, "skool layne": 8, "skool lanee": 7, "skool lean": 7,
"schol lane": 7, "school land": 10, "schol layne": 6, "scholl layne": 6, "school laineh": 6,
"school laney": 7, "school laen": 7, "school laine": 9, "school lainee": 7, "school laeney": 6,
"school lne": 6, "school ln": 5, "skool ln": 5, "school lainn": 7, "school laane": 8,
"school laayne": 7, "school laayn": 6, "school lanah": 6, "school lanuh": 6, "school lenuh": 5,
"school leynuh": 5, "school linee": 7, "school lyni": 5, "school liny": 6, "school laign": 6,
"school laignn": 5, "school lianeuh": 5, "skool laen": 6, "skool laane": 7, "skool laayne": 6,
"school lark": 5, "school lank": 5, "school lankh": 5, "school land": 6, "who lane": 5, 
"Lappost lane": 10, "I am post lane": 10, "lampost lane": 10, "lamppost lane": 9, "lamp post lane": 9, "lamppost laine": 8, "lampost laine": 9,
"lampost lain": 9, "lamppost lain": 8, "lampost lan": 9, "lampost lann": 8, "lampost lanne": 8,
"lampost layne": 8, "lamppost layne": 8, "lampost leyn": 7, "lampost leyne": 7, "lampost lean": 7,
"lampost leane": 6, "lampost leen": 6, "lampost line": 8, "lampost lyne": 8, "lampost liane": 6,
"lampost laen": 7, "lampost laane": 8, "lampost laayne": 7, "lampost laney": 7, "lampost lainee": 6,
"lampost laeney": 6, "lampost ln": 5, "lampost lne": 6, "lamppost laen": 7, "lamppost laane": 8,
"lam post lane": 8, "lambpost lane": 7, "lampoast lane": 7, "lamboast lane": 6, "lampposte lane": 7,
"lamposte lane": 7, "lampost lanah": 6, "lampost lanuh": 6, "lampost lenuh": 5, "lampost leynuh": 5,
"lampost linee": 7, "lampost liny": 6, "lampost laign": 6, "lampost laignn": 5, "lamppost laign": 6,
"lampost lank": 5, "lampost land": 6, "lampost landh": 5, "lamppost land": 6, "lam post layne": 7,
"lamb post lane": 6, "lampoast layne": 6, "lamppost lyne": 8, "lampost lyn": 7, "lampost lahn": 6,
"lampost lahnn": 5, "lampost laenah": 5, "lamppost lahn": 6, "lampost lahnuh": 5, "lampost laineh": 6, "322": 10, "3 2 2": 9, "3-2-2": 9, "3,2,2": 9, "three two two": 9,
"three, two, two": 8, "three-two-two": 8, "three 2 2": 8, "3 two 2": 8, "three 2 two": 8,
"three to two": 7, "three too two": 7, "three two too": 7, "tree two two": 6, "three tutu": 6,
"threetwo two": 7, "three two2": 8, "three2two": 8, "3two2": 8, "three twenty two": 6,
"3 twenty 2": 6, "three score two": 5, "three double two": 6, "3 double 2": 6, "three pair two": 5,
"three second two": 5, "three squared two": 5, "thre two two": 7, "three tu two": 6, "three twu two": 6,
"3-22": 7, "3 22": 7, "three twenty-two": 6, "three twenty twoe": 5, "three two twoe": 7,
"three too too": 6, "3 too 2": 6, "three to too": 6, "three two to": 6, "three to twoo": 6,
"3 2 two": 8, "3 two two": 8, "three 22": 7, "three twenty too": 5, "3-2 two": 7,
"3 two-two": 7, "three-two 2": 7, "3, 2, 2": 9, "3 . 2 . 2": 7, "three dot two dot two": 6,
"three slash two slash two": 5, "3 slash 2 slash 2": 5, "3 colon 2 colon 2": 5, "three colon two colon two": 5, "three and two and two": 5,
"three two twoh": 6, "three two tu": 6, "three tu tu": 5, "3 two too": 6, "three two to": 6, "ian": 10, "iain": 9, "ean": 9, "eon": 8, "eean": 8,
"iyen": 8, "iyan": 9, "ion": 8, "ean": 9, "iaan": 8,
"ianh": 8, "iann": 8, "iane": 8, "ianee": 7, "ianey": 7,
"iyan": 9, "iyan": 9, "iyann": 8, "iyane": 8, "iyaney": 7,
"een": 7, "eeyan": 7, "eion": 6, "ianuh": 6, "ianah": 6,
"ianeh": 6, "ianay": 6, "ianai": 6, "ianei": 6, "ionh": 6,
"ionne": 6, "ione": 6, "ianie": 7, "eanne": 7, "eannee": 6,
"eian": 8, "yian": 7, "yean": 7, "yann": 6, "yen": 6,
"yan": 7, "yaan": 6, "yaen": 6, "yaanuh": 5, "ianoh": 6,
"ianoe": 6, "ianow": 6, "ianyo": 5, "iyenah": 5, "eeyanuh": 5,
"eaney": 6, "eonh": 6, "ionn": 7, "iunn": 5, "ionnuh": 5,
"eanuh": 6, "iyunn": 5, "eanneuh": 5, "ianye": 6, "iayn": 6, "ian griffin": 10, "iain griffin": 9, "ean griffin": 9, "ian griffen": 9, "ian griffon": 8,
"ian grifin": 9, "ian grifinn": 8, "ian griffinn": 8, "ian griffyn": 8, "ian griphon": 7,
"ian grifon": 8, "iyan griffin": 9, "iyan griffen": 8, "eon griffin": 8, "ion griffin": 8,
"ian griffin": 10, "ian griffinh": 7, "ian griffinne": 7, "ian griffinee": 6, "ian griffine": 7,
"ian griffan": 7, "ian griffane": 6, "ian griffinuh": 6, "ian griffinah": 6, "ian griffyne": 7,
"ian griffynne": 6, "ian grifin": 9, "ian grifon": 8, "ian griphinn": 6, "ian grifenn": 7,
"ian griffonh": 6, "ian griffone": 6, "ian griffoney": 5, "ian griffanah": 5, "ian griffenu": 5,
"ian griffinay": 6, "ian griffineeuh": 5, "ian griffy": 6, "ian grify": 6, "ian grifyne": 5,
"ian griffinnuh": 5, "ian grifunn": 5, "ian grifone": 6, "ian grifoneh": 5, "ian grifoney": 5,
"ian grifune": 5, "ian grifuhn": 5, "ian grifen": 8, "ian gryffin": 7, "ian gryffyn": 6,
"ian grifyn": 7, "ian griffiun": 5, "ian grifyun": 5, "iyan gryffin": 6, "eon gryffin": 5,
"ian grifinny": 6, "ian griffinni": 6, "ian griffini": 6, "ian griphine": 5, "ian griphiney": 5,












    // Add more as needed
};
console.log('[CONFIG] Loaded BANNED_WORDS:', Object.keys(BANNED_WORDS));

// --- BOT SETUP ---
const client = new Client({ intents: [GatewayIntentBits.Guilds, GatewayIntentBits.GuildMessages, GatewayIntentBits.MessageContent] });
let periodicInterval = null;

client.once(Events.ClientReady, async () => {
    console.log(`[BOT] Logged in as ${client.user.tag}.`);
    console.log(`[BOT] Ready to start on ${client.guilds.cache.size} servers.`);

    const commands = [
        new SlashCommandBuilder().setName('setmonitoredchannel').setDescription('Sets the channel to monitor for bot messages.').addChannelOption(o => o.setName('channel').setDescription('The channel to monitor').setRequired(true)),
        new SlashCommandBuilder().setName('setoutputchannel').setDescription('Sets the channel to post timeout notifications.').addChannelOption(o => o.setName('channel').setDescription('The channel for notifications').setRequired(true)),
        new SlashCommandBuilder().setName('setannouncementchannel').setDescription('Sets the channel for periodic announcements.').addChannelOption(o => o.setName('channel').setDescription('The channel for announcements').setRequired(true)),
        new SlashCommandBuilder().setName('ignoreuser').setDescription('Adds or removes a user from the ignore list.').addUserOption(o => o.setName('user').setDescription('The user to ignore/unignore').setRequired(true)),
        new SlashCommandBuilder().setName('ignorerole').setDescription('Adds or removes a role from the ignore list.').addRoleOption(o => o.setName('role').setDescription('The role to ignore/unignore').setRequired(true)),
        new SlashCommandBuilder().setName('toggleping').setDescription('Enables or disables pinging the user in the notification.'),
        new SlashCommandBuilder().setName('timeoutcount').setDescription('Gets the timeout count for a user.').addUserOption(o => o.setName('user').setDescription('The user to check').setRequired(true)),
        new SlashCommandBuilder().setName('setmultiplier').setDescription('Sets the punishment multiplier.').addNumberOption(o => o.setName('multiplier').setDescription('The multiplier (e.g., 1.5)').setRequired(true)),
        new SlashCommandBuilder().setName('setperiodicmessage').setDescription('Sets and enables/disables the periodic message.').addStringOption(o => o.setName('message').setDescription('The message to send').setRequired(true)).addBooleanOption(o => o.setName('enabled').setDescription('True to enable, false to disable').setRequired(true)),
    ].map(command => command.toJSON());

    try {
        await client.application.commands.set(commands, process.env.GUILD_ID);
        console.log(`[COMMANDS] Successfully registered ${commands.length} slash commands for guild: ${process.env.GUILD_ID}.`);
    } catch (error) {
        console.error('[COMMANDS][ERROR] Error registering application commands:', error);
    }
});

client.on(Events.InteractionCreate, async interaction => {
    if (!interaction.isChatInputCommand()) return;
    
    console.log(`[COMMAND] Received command: /${interaction.commandName} from user ${interaction.user.tag} in guild ${interaction.guild.name}`);

    if (!interaction.member.permissions.has(PermissionFlagsBits.Administrator)) {
        console.log(`[COMMAND][DENIED] User ${interaction.user.tag} lacks Administrator permission.`);
        return interaction.reply({ content: 'You do not have permission to use this command.', ephemeral: true });
    }

    const { commandName } = interaction;

    if (commandName === 'setmonitoredchannel') {
        const channel = interaction.options.getChannel('channel');
        setGuildSetting(interaction.guild.id, 'monitored_channel_id', channel.id);
        await interaction.reply(`Monitored channel has been set to ${channel}.`);

    } else if (commandName === 'setoutputchannel') {
        const channel = interaction.options.getChannel('channel');
        setGuildSetting(interaction.guild.id, 'output_channel_id', channel.id);
        await interaction.reply(`Output channel has been set to ${channel}.`);

    } else if (commandName === 'setannouncementchannel') {
        const channel = interaction.options.getChannel('channel');
        setGuildSetting(interaction.guild.id, 'announcement_channel_id', channel.id);
        await interaction.reply(`Announcement channel has been set to ${channel}.`);

    } else if (commandName === 'ignoreuser') {
        const user = interaction.options.getUser('user');
        getGuildSettings(interaction.guild.id, async (settings) => {
            const ignoredList = settings.ignored_users || [];
            const index = ignoredList.indexOf(user.id);
            if (index > -1) {
                ignoredList.splice(index, 1);
                await interaction.reply(`User ${user.tag} has been **removed** from the ignore list.`);
                console.log(`[COMMAND] User ${user.tag} (${user.id}) removed from ignore list.`);
            } else {
                ignoredList.push(user.id);
                await interaction.reply(`User ${user.tag} has been **added** to the ignore list.`);
                console.log(`[COMMAND] User ${user.tag} (${user.id}) added to ignore list.`);
            }
            setGuildSetting(interaction.guild.id, 'ignored_users', JSON.stringify(ignoredList));
        });

    } else if (commandName === 'ignorerole') {
        const role = interaction.options.getRole('role');
        getGuildSettings(interaction.guild.id, async (settings) => {
const ignoredList = settings.ignored_roles || [];
            const index = ignoredList.indexOf(role.id);
            if (index > -1) {
                ignoredList.splice(index, 1);
                await interaction.reply(`Role ${role.name} has been **removed** from the ignore list.`);
                console.log(`[COMMAND] Role ${role.name} (${role.id}) removed from ignore list.`);
            } else {
                ignoredList.push(role.id);
                await interaction.reply(`Role ${role.name} has been **added** to the ignore list.`);
                console.log(`[COMMAND] Role ${role.name} (${role.id}) added to ignore list.`);
            }
            setGuildSetting(interaction.guild.id, 'ignored_roles', JSON.stringify(ignoredList));
        });

    } else if (commandName === 'toggleping') {
        getGuildSettings(interaction.guild.id, async (settings) => {
            const newState = !settings.ping_user;
            setGuildSetting(interaction.guild.id, 'ping_user', Number(newState));
            await interaction.reply(`Pinging the user on timeout is now **${newState ? 'ENABLED' : 'DISABLED'}**.`);
            console.log(`[COMMAND] Ping setting toggled to: ${newState}`);
        });

    } else if (commandName === 'timeoutcount') {
        const user = interaction.options.getUser('user');
        console.log(`[COMMAND] Fetching timeout count for user: ${user.tag}`);
        db.all("SELECT word, COUNT(*) as count FROM timeout_history WHERE user_id = ? AND guild_id = ? GROUP BY word", [user.id, interaction.guild.id], (err, rows) => {
            if (err) {
                console.error('[DB][ERROR] Could not fetch timeout count:', err);
                return interaction.reply({ content: 'An error occurred while fetching the count.', ephemeral: true });
            }
            if (rows.length === 0) {
                console.log(`[DB] No timeout history found for user ${user.tag}.`);
                return interaction.reply({ content: `${user.tag} has no timeout history.`, ephemeral: true });
            }
            const embed = new EmbedBuilder()
                .setTitle(`Timeout Count for ${user.username}`)
                .setColor('Orange')
                .setDescription(rows.map(row => `**${row.word}**: ${row.count} time(s)`).join('\n'));
            interaction.reply({ embeds: [embed], ephemeral: true });
        });

    } else if (commandName === 'setmultiplier') {
        const multiplier = interaction.options.getNumber('multiplier');
        if (multiplier <= 0) {
            return interaction.reply({ content: 'Multiplier must be a positive number.', ephemeral: true });
        }
        setGuildSetting(interaction.guild.id, 'punishment_multiplier', multiplier);
        await interaction.reply(`Punishment multiplier has been set to **${multiplier}x**.`);
        console.log(`[COMMAND] Punishment multiplier set to: ${multiplier}x`);

    } else if (commandName === 'setperiodicmessage') {
        const message = interaction.options.getString('message');
        const enabled = interaction.options.getBoolean('enabled');
        console.log(`[COMMAND] Setting periodic message. Enabled: ${enabled}, Message: "${message.substring(0, 50)}..."`);
        
        setGuildSetting(interaction.guild.id, 'periodic_message_content', message);
        setGuildSetting(interaction.guild.id, 'periodic_message_enabled', Number(enabled));

        if (periodicInterval) {
            clearInterval(periodicInterval);
            periodicInterval = null;
            console.log('[PERIODIC] Cleared existing periodic message interval.');
        }

        if (enabled) {
            getGuildSettings(interaction.guild.id, (settings) => {
                const announceChannel = client.channels.cache.get(settings.announcement_channel_id);
                if (announceChannel) {
                    periodicInterval = setInterval(() => {
                        console.log(`[PERIODIC] Sending message to channel ${announceChannel.name}.`);
                        announceChannel.send(settings.periodic_message_content).catch(err => console.error("[PERIODIC][ERROR] Failed to send message:", err));
                    }, 31 * 60 * 1000); // 31 minutes
                    interaction.reply(`Periodic message is now **ENABLED**. It will be sent every 31 minutes.`);
                    console.log('[PERIODIC] New periodic message interval started.');
                } else {
                    console.error('[PERIODIC][ERROR] Announcement channel not found or not set.');
                    interaction.reply({ content: 'Periodic message could not be enabled because the announcement channel is not set.', ephemeral: true });
                }
            });
        } else {
            await interaction.reply(`Periodic message is now **DISABLED**.`);
        }
    }
});

// --- CORE MONITORING LOGIC ---
client.on(Events.MessageCreate, async (message) => {
    // Ignore messages from non-bots or from ourself
    if (!message.author.bot || message.author.id === client.user.id) return;

    console.log(`[MONITOR] Bot message detected from ${message.author.tag} in channel #${message.channel.name}`);

    getGuildSettings(message.guild.id, async (settings) => {
        // Check if message is in the monitored channel
        if (settings.monitored_channel_id && message.channel.id !== settings.monitored_channel_id) {
            return;
        }
        console.log(`[MONITOR] Message is in the correct monitored channel. Proceeding with check.`);

        // Check message content for any banned words
        const lowerContent = message.content.toLowerCase();
        let matchedWord = null;
        let baseTimeoutMinutes = null;

        for (const [word, minutes] of Object.entries(BANNED_WORDS)) {
            if (lowerContent.includes(word)) {
                matchedWord = word;
                baseTimeoutMinutes = minutes;
                break; // Stop on first match
            }
        }

        if (!matchedWord) {
            console.log(`[MONITOR] No banned words found in message from ${message.author.tag}.`);
            return; // No banned word found, do nothing
        }

        console.log(`[MONITOR] BANNED WORD DETECTED: "${matchedWord}" from ${message.author.tag}. Base timeout: ${baseTimeoutMinutes} minute(s).`);

        // Get the display name of the message author (the bot)
        const authorDisplayName = message.author.displayName;

        // Find all HUMAN members in the server with a matching display name
        const matchingMembers = message.guild.members.cache.filter(member => {
            // We only want to punish humans, so exclude bots
            if (member.user.bot) {
                return false;
            }
            // Check if the member is on the ignore list
            if (settings.ignored_users.includes(member.id)) {
                console.log(`[MONITOR] Skipping potential target ${member.user.tag} because they are on the user ignore list.`);
                return false;
            }
            // Check if the member has an ignored role
            if (member.roles.cache.some(r => settings.ignored_roles.includes(r.id))) {
                console.log(`[MONITOR] Skipping potential target ${member.user.tag} because they have an ignored role.`);
                return false;
            }
            // Check if the member's display name matches the author's display name
            return member.displayName.toLowerCase() === authorDisplayName.toLowerCase();
        });

        // If there are zero or multiple matches, ignore to avoid ambiguity
        if (matchingMembers.size !== 1) {
            console.log(`[MONITOR] Found ${matchingMembers.size} matching humans for display name "${authorDisplayName}". Punishment skipped to avoid ambiguity.`);
            return;
        }

        const targetMember = matchingMembers.first();
        console.log(`[MONITOR] Target found: ${targetMember.user.tag}. Applying timeout...`);

        // Apply the timeout and send notification
        const multiplier = settings.punishment_multiplier || 1.0;
        const finalTimeoutMinutes = Math.round(baseTimeoutMinutes * multiplier);
        console.log(`[MONITOR] Applying ${finalTimeoutMinutes} minute timeout (base: ${baseTimeoutMinutes}, multiplier: ${multiplier}x).`);

        try {
            await targetMember.timeout(finalTimeoutMinutes * 60 * 1000, `Timed out because a user with the same display name ("${authorDisplayName}") said a banned word: "${matchedWord}"`);
            console.log(`[SUCCESS] Timed out ${targetMember.user.tag} for ${finalTimeoutMinutes} minutes.`);
            addTimeoutEntry(targetMember.id, message.guild.id, matchedWord);

            const outputChannel = client.channels.cache.get(settings.output_channel_id);
            if (outputChannel) {
                const pingUser = settings.ping_user ? `${targetMember}` : '';
                const embed = new EmbedBuilder()
                    .setColor('Red')
                    .setTitle('User Timed Out')
                    .setDescription(`${pingUser} has been timed out.`)
                    .addFields(
                        { name: 'Punished User', value: targetMember.user.tag, inline: true },
                        { name: 'Reason', value: `Display name match with "${message.author.tag}" who said: "${matchedWord}"`, inline: true },
                        { name: 'Duration', value: `${finalTimeoutMinutes} minute(s)`, inline: true }
                    )
                    .setTimestamp();
                await outputChannel.send({ embeds: [embed] });
                console.log(`[NOTIFICATION] Sent timeout notification to #${outputChannel.name}.`);
            } else {
                console.warn(`[NOTIFICATION] Could not send notification, output channel not set or not found.`);
            }
        } catch (err) {
            console.error(`[ERROR] Failed to timeout ${targetMember.user.tag}:`, err);
        }
    });
});

// --- LOGIN TO DISCORD ---
if (!process.env.DISCORD_BOT_TOKEN) {
    console.error('[FATAL][ERROR] DISCORD_BOT_TOKEN not found in .env file. Bot cannot start.');
    process.exit(1);
}

console.log('[SETUP] Attempting to log in to Discord...');
client.login(process.env.DISCORD_BOT_TOKEN);