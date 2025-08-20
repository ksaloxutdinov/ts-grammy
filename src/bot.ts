import { Bot, Context, InlineKeyboard, InputFile } from "grammy";
import { config } from "dotenv";
import mongoose from "mongoose";
import fs from "fs";
import { User, File } from "./database"; // Corrected import without '.ts' extension
import channels from "../channels.json";

config();

const bot = new Bot<Context>(process.env.BOT_TOKEN!);
const ownerId = Number(process.env.OWNER_ID);
const channelId = process.env.CHANNEL_ID!;
const CHANNELS: { id: string, url: string }[] = channels;

mongoose.connect(process.env.MONGO_URI!)
    .then(() => console.log('✅ Database connected'))
    .catch((err) => console.error('❌ DB Error:', err));

// /start command
bot.command("start", async (ctx) => {
    const { id, first_name, username } = ctx.from;
    const user = await User.findOne({ id });

    if (user) {
        await ctx.reply("Welcome back");
        return;
    }

    await User.create({ id, first_name, username });
    await ctx.reply("Welcome");
});

// /delete <id>
bot.command("delete", async (ctx) => {
    if (ctx.from?.id !== ownerId) return;

    const [, removeId] = ctx.message?.text?.split(" ") || [];
    if (!removeId) return ctx.reply("Please provide a file ID");

    const deleted = await File.findOneAndDelete({ id: removeId });
    if (!deleted) return ctx.reply("Nothing to remove");

    await ctx.reply("File successfully deleted");
});

// /getAll
bot.command("getAll", async (ctx) => {
    if (ctx.from?.id !== ownerId) return;

    const files = await File.find();
    if (!files.length) return ctx.reply("There is nothing at all");

    const filePath = "./files.txt";
    fs.writeFileSync(filePath, files.map(file => file.id).join("\n"));

    await ctx.replyWithDocument(new InputFile(filePath));
    fs.unlinkSync(filePath);
});

// Video upload by owner
bot.on("message:video", async (ctx) => {
    if (ctx.from?.id !== ownerId) {
        await ctx.reply("Enter valid ID to get video file");
        return;
    }

    const fileId = ctx.message.video?.file_id;
    if (!fileId) return;

    const exists = await File.findOne({ fileId });
    if (exists) return ctx.reply("File already exists");

    const files = await File.find().sort({ id: -1 });
    const newId = files[0]?.id ? files[0].id + 1 : 1;

    const file = await File.create({ id: newId, fileId });

    await ctx.api.sendDocument(channelId, fileId, { caption: String(newId) });
    await ctx.reply(`File uploaded: ${file.id}`);
});

// General message handler
bot.on("message:text", async (ctx) => {
    const userId = ctx.from?.id!;
    const message = ctx.message.text.trim();

    if (userId !== ownerId) {
        const notMember: typeof CHANNELS = [];

        for (const channel of CHANNELS) {
            try {
                const member = await ctx.api.getChatMember(channel.id, userId);
                if (member.status === "left") notMember.push(channel);
            } catch {
                notMember.push(channel);
            }
        }

        if (notMember.length) {
            const keyboard = new InlineKeyboard();
            notMember.forEach((ch, i) =>
                keyboard.url(`Channel ${i + 1}`, ch.url)
            );
            keyboard.text("Joined", "joined");

            return ctx.reply("To use the bot, follow these channels:", {
                reply_markup: keyboard,
            });
        }
    }

    if (message === "data" && userId === ownerId) {
        const files = await File.find();
        const users = await User.find();

        fs.writeFileSync("files.json", JSON.stringify(files, null, 2));
        fs.writeFileSync("users.json", JSON.stringify(users, null, 2));

        await ctx.replyWithDocument(new InputFile("files.json"));
        await ctx.replyWithDocument(new InputFile("users.json"));

        fs.rmSync("files.json");
        fs.rmSync("users.json");
        return;
    }

    const id = parseInt(message, 10);
    if (!isNaN(id)) {
        const file = await File.findOne({ id });
        if (file) {
            return ctx.replyWithDocument(file.fileId);
        } else {
            return ctx.reply("404: Video file not found");
        }
    }

    await ctx.reply("Enter valid ID to get video file");
});

// 'Joined' button callback
bot.callbackQuery("joined", async (ctx) => {
    const userId = ctx.from.id;
    await ctx.answerCallbackQuery();

    const notMember: typeof CHANNELS = [];

    for (const channel of CHANNELS) {
        try {
            const member = await ctx.api.getChatMember(channel.id, userId);
            if (member.status === "left") notMember.push(channel);
        } catch {
            notMember.push(channel);
        }
    }

    if (notMember.length) {
        const keyboard = new InlineKeyboard();
        notMember.forEach((ch, i) =>
            keyboard.url(`Channel ${i + 1}`, ch.url)
        );
        keyboard.text("Joined", "joined");

        return ctx.reply("You still did not follow these channels", {
            reply_markup: keyboard,
        });
    } else {
        return ctx.reply("Now you can freely use our bot");
    }
});

// Graceful shutdown
bot.start();
process.once("SIGINT", () => bot.stop());
process.once("SIGTERM", () => bot.stop());
