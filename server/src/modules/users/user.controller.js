import User from "../../models/User.js";

// Get your own profile
export const getProfile = async (req, res) => {
  return res.status(200).json({
    success: true,
    user: {
      userId: req.user.userId,
      username: req.user.username,
      email: req.user.email,
      bio: req.user.bio,
      avatarUrl: req.user.avatarUrl,
    },
  });
};

// Update your own profile
export const updateProfile = async (req, res) => {
  try {
    const user = await User.findByIdAndUpdate(
      req.user._id,
      { $set: req.body },
      {
        new: true,
        runValidators: true,
      },
    );

    if (!user) {
      return res.status(404).json({
        success: false,
        message: "User account not found.",
      });
    }

    return res.status(200).json({
      success: true,
      message: "Profile updated successfully.",
      user: {
        userId: user.userId,
        username: user.username,
        bio: user.bio,
        avatarUrl: user.avatarUrl,
      },
    });
  } catch (error) {
    console.error("Profile update error:", error);

    return res.status(500).json({
      success: false,
      message: "Unable to update profile.",
    });
  }
};

// Find a user using their exact SIDEWAY ID
export const getUserById = async (req, res) => {
  try {
    const { userId } = req.params;

    const user = await User.findOne({ userId }).select(
      "userId username bio avatarUrl",
    );

    if (!user) {
      return res.status(404).json({
        success: false,
        message: "No SIDEWAY user found with this ID.",
      });
    }

    return res.status(200).json({
      success: true,
      user,
    });
  } catch (error) {
    console.error("User lookup error:", error);

    return res.status(500).json({
      success: false,
      message: "Unable to find user.",
    });
  }
};
