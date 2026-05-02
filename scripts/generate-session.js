const { TelegramClient } = require("telegram");
const { StringSession } = require("telegram/sessions");
const input = require("input"); // npm install input

const apiId = 2040; // Default Telegram Android API ID
const apiHash = "b18441a1ff607e10a989891a5462e627"; // Default Telegram Android API Hash

(async () => {
  console.log("--- Telegram Session Generator ---");
  const stringSession = new StringSession(""); // fill this later with the output of this script

  const client = new TelegramClient(stringSession, apiId, apiHash, {
    connectionRetries: 5,
  });

  await client.start({
    phoneNumber: async () => await input.text("Please enter your number: "),
    password: async () => await input.text("Please enter your password: "),
    phoneCode: async () =>
      await input.text("Please enter the code you received: "),
    onError: (err) => console.log(err),
  });

  console.log("\n--- SESSION STRING BELOW ---");
  console.log(client.session.save()); // Save this string to your DB
  console.log("----------------------------\n");
  
  await client.disconnect();
})();
